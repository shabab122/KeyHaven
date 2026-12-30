import { Router } from 'express';
import { z } from 'zod';
import { body, HttpError } from '../http.js';
import { hasStrong } from '../auth/factor-policy.js';
import { event } from '../db/store.js';

const codeData = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();
export function emailRoutes({ store, now, auth, otp, limits, audit }) {
  const api = Router();
  api.post('/email/enable', auth.required, limits.byIp('email-send', 10, 600), async (req, res) => {
    if (req.auth.user.emailTwoFactor || hasStrong(req.auth.user))
      throw new HttpError(409, 'Email verification is already on.');
    res.json(await otp.send(res, req.auth.user, 'enable', req.auth.proof._id));
  });
  api.post('/email/confirm', auth.required, limits.byIp('email-verify', 30), async (req, res) => {
    const { code } = body(req, codeData);
    const user = await otp.verify(req, 'enable', code, req.auth.proof._id);
    const updated = await store.users.findOneAndUpdate(
      { _id: user._id, version: user.version, emailTwoFactor: { $ne: true } },
      {
        $set: { emailTwoFactor: true, emailVerifiedAt: new Date(now()) },
        $inc: { version: 1 },
        $push: event('Email verification enabled', now()),
      },
      { returnDocument: 'after' }
    );
    if (!updated) throw new HttpError(401, 'Sign in again to continue.');
    // Enabling 2FA invalidates every older password-only session.
    await store.sessions.deleteMany({ userId: user._id, ver: { $lte: user.version } });
    await audit.record('factor.email-enabled', user._id, req);
    await auth.issue(res, updated, 'email-otp', req, { signIn: false });
    res.json({ message: 'Email verification is now on.' });
  });
  api.post(
    '/email/enable/resend',
    auth.required,
    limits.byIp('email-send', 10, 600),
    async (req, res) => {
      res.json(await otp.resend(req, res, 'enable', req.auth.proof._id));
    }
  );
  api.post('/email/login/resend', limits.byIp('email-send', 10, 600), async (req, res) => {
    res.json(await otp.resend(req, res, 'login'));
  });
  api.post('/email/login/verify', limits.byIp('email-verify', 30), async (req, res) => {
    const { code } = body(req, codeData);
    const user = await otp.verify(req, 'login', code);
    const saved = await store.users.updateOne(
      { _id: user._id, version: user.version, emailTwoFactor: true },
      { $push: event('Signed in with password and email code', now()) }
    );
    if (!saved.matchedCount) throw new HttpError(401, 'Sign in again to continue.');
    await auth.issue(res, user, 'email-otp', req);
    res.json({ next: 'dashboard' });
  });
  return api;
}
