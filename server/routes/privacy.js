import { Router } from 'express';
import { z } from 'zod';
import { body, HttpError } from '../http.js';
import { passwordField } from './lifecycle.js';
import { reauthenticate } from '../auth/factor-policy.js';
import {
  DELETE_CONFIRMATION,
  EXPORT_LIMITS,
  personalData,
  privacyPreferences,
  requireFreshPrivacy,
} from '../privacy/data.js';
import { requestDeletion } from '../privacy/deletion.js';

export function privacyRoutes(ctx) {
  const { store, auth, limits, now, audit } = ctx;
  const api = Router();
  api.use('/privacy', auth.required);

  async function fresh(req, password) {
    requireFreshPrivacy(req.auth, now());
    await reauthenticate(ctx, req, password);
    const identity = await auth.identify(req);
    requireFreshPrivacy(identity, now());
    if (identity.user._id !== req.auth.user._id || identity.user.version !== req.auth.user.version)
      throw new HttpError(409, 'Account changed. Sign in again and retry.');
    return identity;
  }

  api.post('/privacy/preferences', limits.byIp('privacy-preferences', 20), async (req, res) => {
    const data = body(req, z.object({ maskEmail: z.boolean() }).strict());
    const { user } = req.auth;
    const result = await store.users.updateOne(
      {
        _id: user._id,
        version: user.version,
        disabledAt: null,
        deletionRequestedAt: { $exists: false },
      },
      { $set: { 'privacy.maskEmail': data.maskEmail } }
    );
    if (!result.matchedCount) throw new HttpError(409, 'Account changed. Sign in again and retry.');
    await audit.record('privacy.preference', user._id, req);
    res.json({
      preferences: privacyPreferences({ privacy: data }),
      message: 'Privacy preference saved.',
    });
  });

  api.post('/privacy/export', limits.byIp('privacy-export', 8), async (req, res) => {
    const { password } = body(req, z.object({ password: passwordField }).strict());
    const { user } = await fresh(req, password);
    const [sessions, activity] = await Promise.all([
      store.sessions
        .find(
          { userId: user._id, ver: user.version, ...auth.activeQuery() },
          { projection: { _id: 0, device: 1, method: 1, iat: 1, lastSeenAt: 1, expiresAt: 1 } }
        )
        .sort({ iat: -1 })
        .limit(EXPORT_LIMITS.sessions + 1)
        .toArray(),
      store.auditEvents
        .find(
          { userId: user._id, expiresAt: { $gt: new Date(now()) } },
          {
            projection: {
              _id: 0,
              type: 1,
              label: 1,
              category: 1,
              severity: 1,
              at: 1,
              device: 1,
              method: 1,
              readAt: 1,
            },
          }
        )
        .sort({ at: -1, _id: -1 })
        .limit(EXPORT_LIMITS.activity + 1)
        .toArray(),
    ]);
    const current = await auth.identify(req);
    requireFreshPrivacy(current, now());
    if (current.user._id !== user._id || current.user.version !== user.version)
      throw new HttpError(409, 'Account changed. Try again.');
    await audit.record('privacy.export', user._id, req);
    res
      .set('Content-Disposition', 'attachment; filename="keyhaven-personal-data.json"')
      .json(personalData(current.user, sessions, activity, now()));
  });

  api.post('/privacy/delete', limits.byIp('privacy-delete', 5), async (req, res) => {
    const { password } = body(
      req,
      z.object({ password: passwordField, confirmation: z.literal(DELETE_CONFIRMATION) }).strict()
    );
    const { user } = await fresh(req, password);
    await requestDeletion(store, user, now());
    // The account is already disabled and version bumped; cookie cleanup is best effort.
    try {
      await auth.revoke(req, res);
    } catch {
      console.error('Deletion session cleanup will retry.');
    }
    auth.clearAll(res);
    res
      .status(202)
      .json({
        message:
          'Deletion requested. Sign-in is disabled; permanent cleanup will run in the background.',
      });
  });
  return api;
}
