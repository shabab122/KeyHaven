import { Router } from 'express';
import { z } from 'zod';
import { body, HttpError } from '../http.js';
import { auditView, RETENTION_DAYS } from '../auth/audit.js';

const id = z
  .string()
  .regex(/^(?:[a-f0-9]{64}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/);
const cursorSchema = z.object({ at: z.iso.datetime(), id }).strict();
const querySchema = z
  .object({
    filter: z.enum(['all', 'alerts', 'signins', 'changes']).default('all'),
    before: z
      .string()
      .max(250)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
  })
  .strict();
const PAGE_SIZE = 25;
const alerts = { severity: { $in: ['warning', 'high'] } };
function decode(value) {
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')));
  } catch {
    throw new HttpError(400, 'Invalid activity cursor.');
  }
}

export function activityRoutes({ store, auth, now, limits }) {
  const api = Router();
  const events = store.auditEvents;
  const owned = (req) => ({ userId: req.auth.user._id, expiresAt: { $gt: new Date(now()) } });
  api.get('/activity', auth.required, async (req, res) => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) throw new HttpError(400, 'Invalid activity filter.');
    const { filter, before } = parsed.data;
    const base = owned(req);
    const query = {
      ...base,
      ...(filter === 'alerts' ? alerts : filter !== 'all' ? { category: filter } : {}),
    };
    if (before) {
      const cursor = decode(before),
        at = new Date(cursor.at);
      query.$or = [{ at: { $lt: at } }, { at, _id: { $lt: cursor.id } }];
    }
    const [rows, unread, failed24h, signins24h] = await Promise.all([
      events
        .find(query)
        .sort({ at: -1, _id: -1 })
        .limit(PAGE_SIZE + 1)
        .toArray(),
      events.countDocuments({ ...base, ...alerts, readAt: null }),
      events.countDocuments({
        ...base,
        type: { $in: ['login.failed', 'factor.failed'] },
        at: { $gte: new Date(now() - 86400000) },
      }),
      events.countDocuments({
        ...base,
        type: { $in: ['login.success', 'login.new-device', 'login.backup'] },
        at: { $gte: new Date(now() - 86400000) },
      }),
    ]);
    const page = rows.slice(0, PAGE_SIZE),
      last = page.at(-1);
    const next =
      rows.length > PAGE_SIZE
        ? Buffer.from(JSON.stringify({ at: last.at.toISOString(), id: last._id })).toString(
            'base64url'
          )
        : null;
    res.json({
      events: page.map(auditView),
      next,
      unread,
      failed24h,
      signins24h,
      retentionDays: RETENTION_DAYS,
    });
  });
  api.post('/activity/read', auth.required, limits.byIp('read-alert', 60), async (req, res) => {
    const data = body(req, z.object({ id }).strict());
    const result = await events.updateOne({ ...owned(req), ...alerts, _id: data.id }, [
      { $set: { readAt: { $ifNull: ['$readAt', new Date(now())] } } },
    ]);
    if (!result.matchedCount) throw new HttpError(404, 'Alert not found.');
    res.json({ message: 'Alert marked as read.' });
  });
  api.post('/activity/read-all', auth.required, limits.byIp('read-alert', 60), async (req, res) => {
    body(req, z.object({}).strict());
    const result = await events.updateMany(
      { ...owned(req), ...alerts, readAt: null },
      { $set: { readAt: new Date(now()) } }
    );
    res.json({ marked: result.modifiedCount });
  });
  return api;
}
