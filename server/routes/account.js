import { Router } from 'express';
import { z } from 'zod';
import { checkPassword } from '../../shared/password.js';
import { body, HttpError } from '../http.js';
import { event } from '../db/store.js';
import { randomId } from '../auth/secrets.js';
import { accountView } from '../auth/credentials.js';
import { hashPassword, verifyPassword } from '../auth/hashes.js';

const passwordField = z
  .string()
  .min(1)
  .max(72)
  .refine((s) => s.isWellFormed() && !s.includes('\0') && Buffer.byteLength(s, 'utf8') <= 72);
const loginData = z
  .object({
    email: z.string().trim().max(254).toLowerCase().email(),
    password: passwordField,
  })
  .strict();
const registration = loginData.extend({
  name: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[^\u0000-\u001f\u007f]+$/),
});

export async function accountRoutes(ctx) {
  const { store, config, now, auth, limits, otp } = ctx;
  const api = Router();
  const dummyHash = await hashPassword(randomId(), config.passwordAlgorithm);
  api.get('/config', async (req, res) =>
    res.json({ signedIn: Boolean(await auth.identify(req)), pending: await otp.loginStatus(req) })
  );
  api.post('/register', limits.byIp('register', 6), async (req, res) => {
    const { email, password, name } = body(req, registration);
    const feedback = checkPassword(password, email, name);
    if (!feedback.valid) throw new HttpError(400, feedback.message);
    const passwordHash = await hashPassword(password, config.passwordAlgorithm);
    const createdAt = new Date(now());
    try {
      await store.users.insertOne({
        _id: randomId(),
        email,
        name,
        passwordHash,
        version: 1,
        createdAt,
        emailTwoFactor: false,
        events: [{ label: 'Account created', at: createdAt }],
      });
    } catch (err) {
      if (err.code !== 11000) throw err; // Duplicate email never overwrites an account.
    }
    res.json({ message: 'Registration request received. Sign in with your account details.' });
  });
  api.post('/login', limits.byIp('login', 15), async (req, res) => {
    const { email, password } = body(req, loginData);
    const guard = limits.byAccount('password', email);
    await guard.check();
    const user = await store.users.findOne({ email });
    const matches = await verifyPassword(password, user?.passwordHash ?? dummyHash);
    if (!user || !matches) {
      await guard.fail();
      throw new HttpError(401, 'Email or password is incorrect.');
    }
    await guard.clear();
    await auth.revoke(req, res);
    if (user.emailTwoFactor === true) {
      const result = await otp.send(res, user, 'login');
      return res.status(202).json({ ...result, next: 'verify' });
    }
    const saved = await store.users.updateOne(
      { _id: user._id, version: user.version },
      { $push: event('Signed in with password', now()) }
    );
    if (!saved.matchedCount) throw new HttpError(401, 'Sign in again to continue.');
    await auth.issue(res, user, 'password');
    res.json({ next: 'dashboard' });
  });
  api.get('/me', auth.required, (req, res) => res.json(accountView(req.auth)));
  api.post('/logout', async (req, res) => {
    await auth.revoke(req, res);
    res.status(204).end();
  });
  return api;
}
