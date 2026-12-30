import { Router } from 'express';
import { z } from 'zod';
import { body, HttpError } from '../http.js';
import { event } from '../db/store.js';

export function sessionsRoutes({ store, auth, now, limits, audit }) {
  const api = Router();
  const viewQuery = (req) => ({
    userId: req.auth.user._id,
    ver: req.auth.user.version,
    ...auth.activeQuery(),
  });
  api.get('/sessions', auth.required, async (req, res) => {
    const rows = await store.sessions.find(viewQuery(req)).sort({ iat: -1 }).limit(100).toArray();
    res.json({
      sessions: rows.map((s) => ({
        id: auth.sessionRef(s._id),
        current: s._id === req.auth.proof._id,
        device: s.device ?? 'Existing browser',
        method: s.method,
        createdAt: new Date(s.iat * 1000),
        lastSeenAt: s.lastSeenAt ?? new Date(s.iat * 1000),
        expiresAt: s.expiresAt,
      })),
      idleMinutes: 15,
      absoluteMinutes: 30,
    });
  });
  api.post(
    '/sessions/revoke',
    auth.required,
    limits.byIp('revoke-session', 20),
    async (req, res) => {
      const { id } = body(req, z.object({ id: z.string().regex(/^[a-f0-9]{64}$/) }).strict());
      const rows = await store.sessions
        .find(viewQuery(req), { projection: { _id: 1, iat: 1 } })
        .sort({ iat: -1 })
        .limit(100)
        .toArray();
      const match = rows.find((s) => auth.sessionRef(s._id) === id);
      if (!match) throw new HttpError(404, 'Session not found or already ended.');
      const current = match._id === req.auth.proof._id;
      await store.sessions.deleteOne({ _id: match._id, userId: req.auth.user._id });
      if (current) await auth.revoke(req, res);
      await store.users.updateOne(
        { _id: req.auth.user._id, version: req.auth.user.version },
        { $push: event('Session revoked', now()) }
      );
      await audit.record('session.revoked', req.auth.user._id, req);
      res.json({ message: 'Session signed out.', current });
    }
  );
  api.post(
    '/sessions/revoke-others',
    auth.required,
    limits.byIp('revoke-session', 20),
    async (req, res) => {
      body(req, z.object({}).strict());
      const result = await store.sessions.deleteMany({
        userId: req.auth.user._id,
        ver: req.auth.user.version,
        _id: { $ne: req.auth.proof._id },
      });
      await store.users.updateOne(
        { _id: req.auth.user._id, version: req.auth.user.version },
        { $push: event('Other sessions revoked', now()) }
      );
      await audit.record('session.others-revoked', req.auth.user._id, req);
      res.json({ message: 'Other sessions signed out.', revoked: result.deletedCount });
    }
  );
  return api;
}
