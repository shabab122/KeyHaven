import { randomUUID } from 'node:crypto';
import { lookup } from './secrets.js';
import { deviceLabel } from './credentials.js';

export const RETENTION_DAYS = 90;
const DAY = 86400000;
const FAILURE_WINDOW = 10 * 60 * 1000;
const catalog = Object.freeze({
  'account.created': ['Account created and email verified', 'changes', 'info'],
  'login.success': ['Successful sign-in', 'signins', 'info'],
  'login.new-device': ['Sign-in from an unfamiliar browser or OS', 'signins', 'warning'],
  'login.backup': ['Signed in using a backup code', 'signins', 'high'],
  'login.failed': ['Incorrect password attempt', 'signins', 'info'],
  'factor.failed': ['Incorrect verification attempt', 'signins', 'info'],
  'login.repeated-failures': ['Repeated unsuccessful sign-in attempts', 'signins', 'warning'],
  logout: ['Signed out', 'signins', 'info'],
  'password.changed': ['Password changed', 'changes', 'high'],
  'password.reset': ['Password reset', 'changes', 'high'],
  'privacy.preference': ['Privacy preference updated', 'changes', 'info'],
  'privacy.export': ['Personal data exported', 'changes', 'warning'],
  'profile.updated': ['Profile updated', 'changes', 'info'],
  'email.verified': ['Email verified', 'changes', 'info'],
  'email.changed': ['Email address changed', 'changes', 'high'],
  'factor.email-enabled': ['Email sign-in verification enabled', 'changes', 'warning'],
  'factor.totp-confirm': ['Authenticator configured or replaced', 'changes', 'high'],
  'factor.totp-remove': ['Authenticator removed', 'changes', 'high'],
  'factor.passkey-confirm': ['Passkey registered', 'changes', 'high'],
  'factor.passkey-remove': ['Passkey removed', 'changes', 'high'],
  'factor.recovery-rotate': ['Backup codes regenerated', 'changes', 'high'],
  'factor.recovery-key': ['Independent recovery key replaced', 'changes', 'high'],
  'session.revoked': ['Session signed out', 'changes', 'info'],
  'session.others-revoked': ['Other sessions signed out', 'changes', 'info'],
  'admin.role-changed': ['Account role changed by administrator', 'changes', 'high'],
  'admin.suspended': ['Account suspended by administrator', 'changes', 'high'],
  'admin.restored': ['Account restored by administrator', 'changes', 'high'],
  'admin.sessions-revoked': ['Sessions invalidated by administrator', 'changes', 'high'],
  'admin.granted': ['Administrator access granted by local operator', 'changes', 'high'],
  'admin.revoked': ['Administrator access revoked by local operator', 'changes', 'high'],
  'reauth.failed': ['Incorrect current password during security change', 'changes', 'info'],
});
const methods = new Set(['password', 'email-otp', 'totp', 'passkey', 'recovery-code']);

export function auditEntry(type, userId, time, device, method, id = randomUUID()) {
  if (!Object.hasOwn(catalog, type) || typeof userId !== 'string' || !userId)
    throw new TypeError('Unknown audit event or owner');
  const [label, category, severity] = catalog[type];
  return {
    _id: id,
    userId,
    type,
    label,
    category,
    severity,
    at: new Date(time),
    expiresAt: new Date(time + RETENTION_DAYS * DAY),
    // Only a coarse, fixed vocabulary derived from untrusted user-agent text.
    device,
    ...(methods.has(method) ? { method } : {}),
    ...(severity !== 'info' ? { readAt: null } : {}),
  };
}
export const auditView = (row) => ({
  id: row._id,
  type: row.type,
  label: row.label,
  category: row.category,
  severity: row.severity,
  at: row.at,
  device: row.device,
  method: row.method ?? null,
  unread: row.severity !== 'info' && row.readAt == null,
});

export function makeAudit({ store, config, now }) {
  const events = store.auditEvents;
  const live = () => ({ expiresAt: { $gt: new Date(now()) } });
  // Audit outages must not prevent protection, revocation, or recovery.
  // Log only a fixed diagnostic, never the request or database error contents.
  async function safe(work) {
    try {
      await work();
    } catch {
      console.error('Security audit write failed');
    }
  }
  function row(type, userId, req, method, id) {
    return auditEntry(type, userId, now(), deviceLabel(req?.get('User-Agent') ?? ''), method, id);
  }
  const record = (type, userId, req, method) =>
    safe(async () => {
      await events.insertOne(row(type, userId, req, method));
    });
  function signedIn(userId, req, method) {
    return safe(async () => {
      const current = row('login.success', userId, req, method);
      const successes = {
        userId,
        type: { $in: ['login.success', 'login.new-device', 'login.backup'] },
        ...live(),
      };
      const known = await events.findOne(
        { ...successes, device: current.device },
        { projection: { _id: 1 } }
      );
      const previous = known || (await events.findOne(successes, { projection: { _id: 1 } }));
      const type =
        method === 'recovery-code'
          ? 'login.backup'
          : previous && !known
            ? 'login.new-device'
            : 'login.success';
      await events.insertOne(row(type, userId, req, method));
    });
  }
  function failure(type, userId, req, method) {
    if (!userId) return Promise.resolve();
    return safe(async () => {
      const event = row(type, userId, req, method);
      await events.insertOne(event);
      const count = await events.countDocuments(
        {
          userId,
          type: { $in: ['login.failed', 'factor.failed'] },
          at: { $gte: new Date(event.at.getTime() - FAILURE_WINDOW), $lte: event.at },
          ...live(),
        },
        { limit: 3 }
      );
      if (count < 3) return;
      // At most one alert per account per fixed ten-minute bucket, even under parallel attempts.
      const bucket = Math.floor(event.at.getTime() / FAILURE_WINDOW);
      const id = lookup(config, 'audit-failure-alert', userId + ':' + bucket);
      const alert = row('login.repeated-failures', userId, req, undefined, id);
      try {
        await events.updateOne({ _id: id }, { $setOnInsert: alert }, { upsert: true });
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    });
  }
  async function unreadCount(userId) {
    try {
      return await events.countDocuments({
        userId,
        ...live(),
        severity: { $in: ['warning', 'high'] },
        readAt: null,
      });
    } catch {
      console.error('Security audit summary unavailable');
      return null;
    }
  }
  return { record, signedIn, failure, unreadCount };
}
