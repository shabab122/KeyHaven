import { Router } from 'express';
import { z } from 'zod';
import { body, HttpError } from '../http.js';
import { passwordField } from './lifecycle.js';
import { reauthenticate } from '../auth/factor-policy.js';
import {
  requirePermission,
  requireFreshStaff,
  staffPermission,
  roleOf,
  isSuspended,
} from '../auth/rbac.js';
import { adminEventView, changeAccount } from '../auth/admin-actions.js';

const PAGE = 25;
const accountId = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const logId = z.string().uuid();
const directoryQuery = z
  .object({
    q: z.string().trim().max(254).default(''),
    role: z.enum(['all', 'user', 'auditor', 'admin']).default('all'),
    status: z.enum(['all', 'active', 'suspended']).default('all'),
    after: z.string().max(254).email().optional(),
  })
  .strict();
const logQuery = z
  .object({
    before: z
      .string()
      .max(240)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
  })
  .strict();
const logCursor = z.object({ at: z.iso.datetime(), id: logId }).strict();
const actionBase = {
  id: accountId,
  version: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  password: passwordField,
};
const actionSchema = z.discriminatedUnion('action', [
  z
    .object({ ...actionBase, action: z.literal('role.change'), role: z.enum(['user', 'auditor']) })
    .strict(),
  z
    .object({
      ...actionBase,
      action: z.enum(['account.suspend', 'account.restore', 'sessions.revoke']),
    })
    .strict(),
]);

function query(req, schema) {
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) throw new HttpError(400, 'Invalid administration filter.');
  return parsed.data;
}
function decodeLog(value) {
  try {
    return logCursor.parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')));
  } catch {
    throw new HttpError(400, 'Invalid administration cursor.');
  }
}
const escapeRegex = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const roleCondition = (role) => (role === 'user' ? { $in: [null, 'user'] } : role);

// Projection is an allowlist; computed booleans are returned instead of credential material.
const directoryProjection = {
  _id: 1,
  version: 1,
  name: 1,
  email: 1,
  createdAt: 1,
  role: 1,
  disabledAt: 1,
  deletionRequestedAt: 1,
  verified: {
    $or: [
      { $ne: [{ $ifNull: ['$emailVerifiedAt', null] }, null] },
      { $eq: ['$emailTwoFactor', true] },
    ],
  },
  strongMfa: {
    $or: [
      { $ne: [{ $ifNull: ['$totp.encrypted', null] }, null] },
      { $gt: [{ $size: { $ifNull: ['$passkeys', []] } }, 0] },
    ],
  },
};
export function directoryView(user) {
  return {
    id: user._id,
    version: user.version,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    role: roleOf(user),
    status: isSuspended(user) ? 'suspended' : 'active',
    deletionPending: Boolean(user.deletionRequestedAt),
    verified: Boolean(user.verified),
    strongMfa: Boolean(user.strongMfa),
    // Treat unknown stored roles as protected, not editable as ordinary accounts.
    manageable:
      !user.deletionRequestedAt && (user.role == null || ['user', 'auditor'].includes(user.role)),
  };
}
export function adminRoutes(ctx) {
  const { store, auth, limits, now } = ctx;
  const api = Router();
  api.use('/admin', auth.required);

  api.get(
    '/admin/overview',
    requirePermission('overview'),
    limits.byIp('admin-overview', 60),
    async (req, res) => {
      const [total, suspended, administrators, auditors] = await Promise.all([
        store.users.countDocuments({}),
        store.users.countDocuments({ disabledAt: { $ne: null } }),
        store.users.countDocuments({ role: 'admin' }),
        store.users.countDocuments({ role: 'auditor' }),
      ]);
      res.json({
        role: roleOf(req.auth.user),
        canManage: staffPermission(req.auth, 'manage'),
        total,
        active: total - suspended,
        suspended,
        administrators,
        auditors,
        mutationWindowMinutes: 5,
      });
    }
  );

  api.get(
    '/admin/users',
    requirePermission('directory'),
    limits.byIp('admin-directory', 60),
    async (req, res) => {
      const { q, role, status, after } = query(req, directoryQuery);
      const match = {
        ...(role !== 'all' ? { role: roleCondition(role) } : {}),
        ...(status === 'active'
          ? { disabledAt: null }
          : status === 'suspended'
            ? { disabledAt: { $ne: null } }
            : {}),
      };
      if (q || after) {
        match.email = {
          ...(q ? { $regex: '^' + escapeRegex(q.toLowerCase()) } : {}),
          ...(after ? { $gt: after } : {}),
        };
      }
      const rows = await store.users
        .aggregate([
          { $match: match },
          { $sort: { email: 1 } },
          { $limit: PAGE + 1 },
          { $project: directoryProjection },
        ])
        .toArray();
      const page = rows.slice(0, PAGE);
      res.json({
        users: page.map(directoryView),
        next: rows.length > PAGE ? page.at(-1).email : null,
      });
    }
  );

  api.get(
    '/admin/activity',
    requirePermission('audit'),
    limits.byIp('admin-audit', 60),
    async (req, res) => {
      const { before } = query(req, logQuery);
      const match = { expiresAt: { $gt: new Date(now()) } };
      if (before) {
        const cursor = decodeLog(before),
          at = new Date(cursor.at);
        match.$or = [{ at: { $lt: at } }, { at, _id: { $lt: cursor.id } }];
      }
      const rows = await store.adminEvents
        .find(match)
        .sort({ at: -1, _id: -1 })
        .limit(PAGE + 1)
        .toArray();
      const page = rows.slice(0, PAGE),
        last = page.at(-1);
      res.json({
        events: page.map(adminEventView),
        next:
          rows.length > PAGE
            ? Buffer.from(JSON.stringify({ at: last.at.toISOString(), id: last._id })).toString(
                'base64url'
              )
            : null,
        retentionDays: 90,
      });
    }
  );

  api.post(
    '/admin/account',
    requirePermission('manage'),
    limits.byIp('admin-mutation', 12),
    async (req, res) => {
      const data = body(req, actionSchema);
      requireFreshStaff(req.auth, now());
      await reauthenticate(ctx, req, data.password);
      // Re-read identity after the password check; an account may have been revoked meanwhile.
      const actor = await auth.identify(req);
      requireFreshStaff(actor, now());
      const target = await store.users.findOne({ _id: data.id });
      const result = await changeAccount(ctx, {
        actor: actor.user,
        target,
        action: data.action,
        role: data.role,
        expectedVersion: data.version,
        req,
      });
      res.json(result);
    }
  );
  return api;
}
