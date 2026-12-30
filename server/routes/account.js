import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcrypt';
import { checkPassword } from '../../shared/password.js';
import { body, HttpError } from '../http.js';
import { event } from '../db/store.js';
import { randomId } from '../auth/secrets.js';
import { accountView } from '../auth/credentials.js';

export const passwordField = z
  .string()
  .min(1)
  .max(72)
  .refine((s) => s.isWellFormed() && !s.includes('\0') && Buffer.byteLength(s, 'utf8') <= 72);
const loginData = z
  .object({ email: z.string().trim().max(254).toLowerCase().email(), password: passwordField })
  .strict();
const registration = loginData.extend({
  name: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[^\u0000-\u001f\u007f]+$/),
});
const publicResult = {
  message: 'Registration request received. Sign in with your account details.',
};

export async function accountRoutes(ctx) {
  const { store, config, now, auth, limits } = ctx;
  const api = Router();
  const dummyHash = await bcrypt.hash(randomId(), config.cost);

  api.get('/config', async (req, res) =>
    res.json({ mode: config.mode, signedIn: Boolean(await auth.identify(req)) })
  );
  api.post('/register', limits.byIp('register', 6), async (req, res) => {
    const { email, password, name } = body(req, registration);
    const feedback = checkPassword(password, email, name);
    if (!feedback.valid) throw new HttpError(400, feedback.message);
    const passwordHash = await bcrypt.hash(password, config.cost);
    const createdAt = new Date(now());
    try {
      await store.users.insertOne({
        _id: randomId(),
        email,
        name,
        passwordHash,
        version: 1,
        createdAt,
        events: [{ label: 'Account created', at: createdAt }],
      });
    } catch (err) {
      if (err.code !== 11000) throw err;
      // Same status and message for an existing address. Never replace the password.
    }
    res.status(200).json(publicResult);
  });

  api.post('/login', limits.byIp('login', 15), async (req, res) => {
    const { email, password } = body(req, loginData);
    const guard = limits.byAccount('password', email);
    await guard.check();
    const user = await store.users.findOne({ email });
    const matches = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
    if (!user || !matches) {
      await guard.fail();
      throw new HttpError(401, 'Email or password is incorrect.');
    }
    await guard.clear();
    await auth.revoke(req, res);
    const saved = await store.users.updateOne(
      { _id: user._id, version: user.version },
      { $push: event('Signed in with password', now()) }
    );
    if (!saved.matchedCount) throw new HttpError(401, 'Sign in again to continue.');
    await auth.issue(res, user, 'password');
    res.json({ next: 'dashboard' });
  });

  api.get('/me', auth.required, (req, res) => res.json(accountView(req.auth, config.mode)));
  api.post('/logout', async (req, res) => {
    await auth.revoke(req, res);
    res.status(204).end();
  });
  return api;
}
