import { Router } from 'express';
import { hasMfa, recoveryHash, digestMatches, reauthenticate } from '../auth/factor-policy.js';
import { z } from 'zod';
import { body, HttpError } from '../http.js';
import { event } from '../db/store.js';
import { lookup, randomId } from '../auth/secrets.js';
import { hashPassword } from '../auth/hashes.js';
import { checkPassword } from '../../shared/password.js';
import { isSuspended } from '../auth/rbac.js';
import { verifiedEmail } from '../auth/account-links.js';

export const emailField = z.string().trim().max(254).toLowerCase().email();
export const nameField = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[^\u0000-\u001f\u007f]+$/);
export const passwordField = z
  .string()
  .min(1)
  .max(72)
  .refine((s) => s.isWellFormed() && !s.includes('\0') && Buffer.byteLength(s, 'utf8') <= 72);
const token = z.string().regex(/^[\w-]{43}$/);
const passwordOnly = z.object({ password: passwordField }).strict();
const publicRequest = z.object({ email: emailField }).strict();
const publicMessage =
  'If this address is eligible, an email will arrive shortly. Check your inbox and spam folder.';
const stale = () =>
  new HttpError(409, 'Your account changed. Sign in or request a new link and try again.');

export function lifecycleRoutes(ctx) {
  const { store, config, now, auth, limits, accountLinks: links } = ctx;
  const api = Router();
  const time = () => new Date(now());
  const validPassword = (password, email, name) => {
    const feedback = checkPassword(password, email, name);
    if (!feedback.valid) throw new HttpError(400, feedback.message);
  };
  async function revokePrevious(req, res, user) {
    await store.sessions.deleteMany({ userId: user._id, ver: { $lte: user.version } });
    await auth.revoke(req, res);
  }
  // No password is accepted until possession of the registration link is proven.
  api.post('/register', limits.byIp('register', 6), async (req, res) => {
    const { email } = body(req, publicRequest);
    await limits.consume('register-link', email, 5, 3600);
    links.enqueue(async () => {
      if (!(await store.users.findOne({ email }, { projection: { _id: 1 } })))
        await links.issue({ purpose: 'register', email });
    });
    res.status(202).json({ message: publicMessage });
  });
  api.post('/register/inspect', limits.byIp('link-inspect', 30), async (req, res) => {
    const data = body(req, z.object({ token }).strict());
    const row = await links.inspect(data.token, 'register');
    res.json({ email: row.email });
  });
  api.post('/register/complete', limits.byIp('register-complete', 10), async (req, res) => {
    const data = body(req, z.object({ token, name: nameField, password: passwordField }).strict());
    const row = await links.inspect(data.token, 'register');
    validPassword(data.password, row.email, data.name);
    const passwordHash = await hashPassword(data.password, config.passwordAlgorithm);
    await links.consume(row);
    const userId = randomId();
    try {
      await store.users.insertOne({
        _id: userId,
        email: row.email,
        name: data.name,
        passwordHash,
        version: 1,
        role: 'user',
        createdAt: time(),
        emailVerifiedAt: time(),
        emailTwoFactor: false,
        events: [{ label: 'Account created and email verified', at: time() }],
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      throw stale();
    }
    await ctx.audit.record('account.created', userId, req);
    res.status(201).json({ message: 'Account created. Sign in with your new password.' });
  });

  api.post('/password/forgot', limits.byIp('forgot-password', 6), async (req, res) => {
    const { email } = body(req, publicRequest);
    await limits.consume('reset-link', email, 5, 3600);
    links.enqueue(async () => {
      const user = await store.users.findOne({ email });
      if (verifiedEmail(user) && !isSuspended(user))
        await links.issue({ purpose: 'reset', email, user });
    });
    res.status(202).json({ message: publicMessage });
  });
  async function resetUser(raw) {
    const row = await links.inspect(raw, 'reset');
    const user = await store.users.findOne({
      _id: row.userId,
      version: row.version,
      email: row.email,
    });
    if (!user || isSuspended(user) || !verifiedEmail(user)) throw stale();
    return { row, user };
  }
  api.post('/password/reset/inspect', limits.byIp('link-inspect', 30), async (req, res) => {
    const { token: raw } = body(req, z.object({ token }).strict());
    const { user } = await resetUser(raw);
    res.json({ email: user.email, recoveryKeyRequired: hasMfa(user) });
  });
  api.post('/password/reset', limits.byIp('password-reset', 10), async (req, res) => {
    const data = body(
      req,
      z
        .object({
          token,
          password: passwordField,
          recoveryKey: z
            .string()
            .regex(/^(?:[\w-]{43}|[\w-]{22})$/)
            .optional(),
        })
        .strict()
    );
    const { row, user } = await resetUser(data.token);
    await limits.consume('reset-attempt', user._id, 8, 900);
    let backupHash = null,
      legacyKey = false;
    if (hasMfa(user)) {
      const supplied = lookup(config, 'recovery-key', data.recoveryKey ?? '');
      legacyKey = digestMatches(user.recoveryKeyHash, supplied);
      const candidate = recoveryHash(config, data.recoveryKey ?? '');
      if (user.recoveryCodeHashes?.includes(candidate)) backupHash = candidate;
      if (!legacyKey && !backupHash)
        throw new HttpError(
          403,
          'A valid independent recovery key or unused backup code is required for this account.'
        );
    }
    validPassword(data.password, user.email, user.name);
    const passwordHash = await hashPassword(data.password, config.passwordAlgorithm);
    await links.consume(row);
    const changed = await store.users.updateOne(
      {
        _id: user._id,
        version: user.version,
        ...(legacyKey ? { recoveryKeyHash: user.recoveryKeyHash } : {}),
        ...(backupHash ? { recoveryCodeHashes: backupHash } : {}),
      },
      {
        $set: { passwordHash },
        $inc: { version: 1 },
        $unset: { recoveryKeyHash: '' },
        ...(backupHash ? { $pull: { recoveryCodeHashes: backupHash } } : {}),
        $push: event('Password reset', now()),
      }
    );
    if (!changed.matchedCount) throw stale();
    await revokePrevious(req, res, user);
    await ctx.audit.record('password.reset', user._id, req);
    // A successful reset invalidates earlier recovery links by account version; no automatic login.
    links.notify(user.email, 'notice-password');
    res.json({ message: 'Password reset. Sign in again with your new password.' });
  });

  api.post('/account/profile', auth.required, limits.byIp('profile', 20), async (req, res) => {
    const { name } = body(req, z.object({ name: nameField }).strict());
    const user = req.auth.user;
    const result = await store.users.updateOne(
      { _id: user._id, version: user.version },
      {
        $set: { name },
        $push: event('Profile updated', now()),
      }
    );
    if (!result.matchedCount) throw stale();
    await ctx.audit.record('profile.updated', user._id, req);
    res.json({ name, message: 'Profile updated.' });
  });
  api.post(
    '/password/change',
    auth.required,
    limits.byIp('password-change', 10),
    async (req, res) => {
      const data = body(
        req,
        z.object({ password: passwordField, newPassword: passwordField }).strict()
      );
      const user = req.auth.user;
      await reauthenticate(ctx, req, data.password);
      if (data.password === data.newPassword)
        throw new HttpError(400, 'Choose a different password.');
      validPassword(data.newPassword, user.email, user.name);
      const passwordHash = await hashPassword(data.newPassword, config.passwordAlgorithm);
      const result = await store.users.updateOne(
        { _id: user._id, version: user.version },
        {
          $set: { passwordHash },
          $inc: { version: 1 },
          $push: event('Password changed', now()),
        }
      );
      if (!result.matchedCount) throw stale();
      await revokePrevious(req, res, user);
      await ctx.audit.record('password.changed', user._id, req);
      links.notify(user.email, 'notice-password');
      res.json({ message: 'Password changed. Sign in again.' });
    }
  );
  api.post(
    '/account/recovery-key',
    auth.required,
    limits.byIp('recovery-key', 6),
    async (req, res) => {
      const { password } = body(req, passwordOnly);
      const user = req.auth.user;
      if (!hasMfa(user)) throw new HttpError(400, 'Enable a sign-in verification method first.');
      await reauthenticate(ctx, req, password);
      const raw = randomId();
      const result = await store.users.updateOne(
        { _id: user._id, version: user.version },
        {
          $set: { recoveryKeyHash: lookup(config, 'recovery-key', raw) },
          $inc: { version: 1 },
          $push: event('Recovery key replaced', now()),
        }
      );
      if (!result.matchedCount) throw stale();
      await revokePrevious(req, res, user);
      await ctx.audit.record('factor.recovery-key', user._id, req);
      links.notify(user.email, 'notice-recovery');
      res.json({
        recoveryKey: raw,
        message: 'Save this key offline. All sessions were signed out.',
      });
    }
  );

  async function sendSettingsLink(req, res, purpose, email) {
    const user = req.auth.user;
    await limits.consume('settings-link:' + purpose, user._id, 5, 3600);
    await limits.consume('settings-link-target', email, 5, 3600);
    await links.issue({ purpose, email, user, binding: req.auth.proof._id });
    res.json({
      message: 'Verification link sent. Open it in this same signed-in browser within 15 minutes.',
    });
  }
  api.post(
    '/account/verify-email',
    auth.required,
    limits.byIp('settings-link', 10),
    async (req, res) => {
      body(req, z.object({}).strict());
      if (verifiedEmail(req.auth.user)) throw new HttpError(409, 'Email is already verified.');
      await sendSettingsLink(req, res, 'verify', req.auth.user.email);
    }
  );
  api.post(
    '/account/change-email',
    auth.required,
    limits.byIp('settings-link', 10),
    async (req, res) => {
      const data = body(req, z.object({ password: passwordField, email: emailField }).strict());
      const user = req.auth.user;
      await reauthenticate(ctx, req, data.password);
      if (!verifiedEmail(user))
        throw new HttpError(403, 'Verify your current email before changing it.');
      if (data.email === user.email) throw new HttpError(400, 'Choose a different email address.');
      await sendSettingsLink(req, res, 'change', data.email);
    }
  );
  api.post(
    '/account/confirm-email',
    auth.required,
    limits.byIp('confirm-email', 15),
    async (req, res) => {
      const data = body(req, z.object({ token, purpose: z.enum(['verify', 'change']) }).strict());
      const row = await links.inspect(data.token, data.purpose);
      const { user, proof } = req.auth;
      if (row.userId !== user._id || row.version !== user.version || row.binding !== proof._id)
        throw new HttpError(403, 'Open the link in the same signed-in browser that requested it.');
      if (data.purpose === 'verify' && row.email !== user.email) throw stale();
      await links.consume(row);
      let result;
      try {
        result = await store.users.updateOne(
          { _id: user._id, version: user.version },
          {
            $set: { email: row.email, emailVerifiedAt: time() },
            ...(data.purpose === 'change' ? { $inc: { version: 1 } } : {}),
            $push: event(
              data.purpose === 'change' ? 'Email address changed' : 'Email address verified',
              now()
            ),
          }
        );
      } catch (error) {
        if (error.code !== 11000) throw error;
        throw new HttpError(
          409,
          'This email address cannot be used. Request a new link with another address.'
        );
      }
      if (!result.matchedCount) throw stale();
      if (data.purpose === 'change') {
        await revokePrevious(req, res, user);
        links.notify(user.email, 'notice-email');
      }
      await ctx.audit.record(
        data.purpose === 'change' ? 'email.changed' : 'email.verified',
        user._id,
        req
      );
      res.json({
        message: data.purpose === 'change' ? 'Email changed. Sign in again.' : 'Email verified.',
        signIn: data.purpose === 'change',
      });
    }
  );
  return api;
}
