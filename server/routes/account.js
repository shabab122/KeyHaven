import { Router } from 'express';
import { z } from 'zod';
import { body, HttpError } from '../http.js';
import { event } from '../db/store.js';
import { randomId } from '../auth/secrets.js';
import { accountView } from '../auth/credentials.js';
import { hashPassword, verifyPassword } from '../auth/hashes.js';
import { isSuspended } from '../auth/rbac.js';
import { hasStrong } from '../auth/factor-policy.js';
import { emailField, passwordField } from './lifecycle.js';

const loginData = z.object({ email: emailField, password: passwordField }).strict();

export async function accountRoutes(ctx) {
  const { store, config, now, auth, limits, otp } = ctx;
  const api = Router();
  const dummyHash = await hashPassword(randomId(), config.passwordAlgorithm);
  api.get('/config', async (req, res) =>
    res.json({
      signedIn: Boolean(await auth.identify(req)),
      pending: (await ctx.advanced.status(req)) ?? (await otp.loginStatus(req)),
      passkeyAvailable: config.passkeyAvailable,
    })
  );
  api.post('/login', limits.byIp('login', 15), async (req, res) => {
    const { email, password } = body(req, loginData);
    const guard = limits.byAccount('password', email);
    await guard.check();
    const user = await store.users.findOne({ email });
    const matches = await verifyPassword(password, user?.passwordHash ?? dummyHash);
    if (!user || !matches) {
      try {
        await guard.fail();
      } finally {
        await ctx.audit.failure('login.failed', user?._id, req, 'password');
      }
      throw new HttpError(401, 'Email or password is incorrect.');
    }
    if (isSuspended(user)) throw new HttpError(401, 'Email or password is incorrect.');
    await guard.clear();
    await auth.revoke(req, res);
    if (hasStrong(user)) return res.status(202).json(await ctx.advanced.beginLogin(res, user));
    if (user.emailTwoFactor === true) {
      const result = await otp.send(res, user, 'login');
      return res.status(202).json({ ...result, next: 'verify' });
    }
    const saved = await store.users.updateOne(
      { _id: user._id, version: user.version },
      { $push: event('Signed in with password', now()) }
    );
    if (!saved.matchedCount) throw new HttpError(401, 'Sign in again to continue.');
    await auth.issue(res, user, 'password', req);
    res.json({ next: 'dashboard' });
  });
  api.get('/me', auth.required, async (req, res) =>
    res.json({
      ...accountView(req.auth, config),
      unreadAlerts: await ctx.audit.unreadCount(req.auth.user._id),
    })
  );
  api.post('/logout', async (req, res) => {
    const identity = await auth.identify(req);
    await auth.revoke(req, res);
    if (identity) await ctx.audit.record('logout', identity.user._id, req);
    res.status(204).end();
  });
  return api;
}
