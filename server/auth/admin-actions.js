import { randomUUID } from 'node:crypto';
import { HttpError } from '../http.js';
import { event } from '../db/store.js';
import { canEnrollStaff, isManageable, isSuspended, roleOf } from './rbac.js';

const RETENTION = 90 * 86400000;
const definitions = Object.freeze({
  'role.change': 'Account role changed',
  'account.suspend': 'Account suspended',
  'account.restore': 'Account restored',
  'sessions.revoke': 'Account sessions invalidated',
  'admin.grant': 'Administrator granted by local operator',
  'admin.revoke': 'Administrator revoked by local operator',
});
const accountEvent = Object.freeze({
  'role.change': 'admin.role-changed',
  'account.suspend': 'admin.suspended',
  'account.restore': 'admin.restored',
  'sessions.revoke': 'admin.sessions-revoked',
  'admin.grant': 'admin.granted',
  'admin.revoke': 'admin.revoked',
});
const roleFilter = { $in: [null, 'user', 'auditor'] };
const status = (user) => (isSuspended(user) ? 'suspended' : 'active');
const state = (user) => ({ role: roleOf(user), status: status(user) });
const conflict = () => new HttpError(409, 'Account changed. Refresh and try again.');

export function adminEvent({ action, actorId, target, next, now }) {
  if (!Object.hasOwn(definitions, action)) throw new TypeError('Unknown administrative action');
  return {
    _id: randomUUID(),
    action,
    label: definitions[action],
    actorId,
    targetId: target._id,
    before: state(target),
    after: state(next),
    at: new Date(now),
    expiresAt: new Date(now + RETENTION),
  };
}
export const adminEventView = ({ _id, action, label, actorId, targetId, before, after, at }) => ({
  id: _id,
  action,
  label,
  actorId,
  targetId,
  before,
  after,
  at,
});

// The account version and latest administrative change are committed together.
// Revocation is immediate for new requests even if physical old-session cleanup fails;
// every authenticated request checks the account version against its session.
async function commit(ctx, { actorId, target, next, action, filter, req }) {
  const { store, now, audit } = ctx;
  const change = adminEvent({ action, actorId, target, next, now: now() });
  const { matchedCount } = await store.users.updateOne(
    {
      _id: target._id,
      version: target.version,
      deletionRequestedAt: { $exists: false },
      ...filter,
    },
    {
      $set: {
        role: next.role,
        disabledAt: next.disabledAt ?? null,
        lastAdministrativeChange: change,
      },
      $inc: { version: 1 },
      $push: event(definitions[action], now()),
    }
  );
  if (!matchedCount) throw conflict();
  // Independent operations are best effort after the authoritative account change.
  // The latest action stays in the account document if the central audit insert fails.
  const results = await Promise.allSettled([
    store.sessions.deleteMany({ userId: target._id, ver: { $lte: target.version } }),
    store.adminEvents.insertOne(change),
    audit.record(accountEvent[action], target._id, req),
  ]);
  if (results.some((result) => result.status === 'rejected'))
    console.error(
      'Administrative follow-up failed; account version and last change were committed.'
    );
  return { message: definitions[action] + '.', logStored: results[1].status === 'fulfilled' };
}
export async function changeAccount(ctx, { actor, target, action, role, expectedVersion, req }) {
  if (roleOf(actor) !== 'admin' || !canEnrollStaff(actor))
    throw new HttpError(403, 'Administrator permission is required.');
  if (!isManageable(actor, target)) throw new HttpError(404, 'Manageable account not found.');
  if (target.version !== expectedVersion) throw conflict();
  const next = { ...target, role: roleOf(target), disabledAt: target.disabledAt ?? null };
  switch (action) {
    case 'role.change':
      if (!['user', 'auditor'].includes(role)) throw new HttpError(400, 'Unsupported role.');
      if (role === roleOf(target)) throw new HttpError(409, 'Account already has that role.');
      if (role === 'auditor' && !canEnrollStaff(target))
        throw new HttpError(
          409,
          'The account must be active, email-verified and enrolled in an authenticator or passkey.'
        );
      next.role = role;
      break;
    case 'account.suspend':
      if (isSuspended(target)) throw new HttpError(409, 'Account is already suspended.');
      next.disabledAt = new Date(ctx.now());
      break;
    case 'account.restore':
      if (!isSuspended(target)) throw new HttpError(409, 'Account is not suspended.');
      next.disabledAt = null;
      break;
    case 'sessions.revoke':
      if (isSuspended(target)) throw new HttpError(409, 'Suspended accounts cannot sign in.');
      break;
    default:
      throw new HttpError(400, 'Unsupported administrative action.');
  }
  return commit(ctx, {
    actorId: actor._id,
    target,
    next,
    action,
    filter: { role: roleFilter },
    req,
  });
}

// Called only by the trusted local operator CLI, never an HTTP route.
// Explicit operator access to the database is the trust boundary.
export async function setAdministrator(ctx, target, operation) {
  if (!target) throw new HttpError(404, 'Account not found.');
  if (operation === 'grant') {
    if (roleOf(target) === 'admin')
      throw new HttpError(409, 'Account is already an administrator.');
    if (!isManageable({ _id: 'local-operator' }, target) || !canEnrollStaff(target))
      throw new HttpError(
        409,
        'Use an active, email-verified account with an authenticator or passkey.'
      );
    return commit(ctx, {
      actorId: 'local-operator',
      target,
      next: { ...target, role: 'admin' },
      action: 'admin.grant',
      filter: { role: roleFilter },
    });
  }
  if (operation === 'revoke') {
    if (target.role !== 'admin') throw new HttpError(409, 'This account is not an administrator.');
    return commit(ctx, {
      actorId: 'local-operator',
      target,
      next: { ...target, role: 'user' },
      action: 'admin.revoke',
      filter: { role: 'admin' },
    });
  }
  throw new HttpError(400, 'Unsupported operator action.');
}
