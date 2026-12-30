import { Router } from 'express';
import { z } from 'zod';
import QRCode from 'qrcode';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { body, HttpError } from '../http.js';
import { event } from '../db/store.js';
import { isSuspended } from '../auth/rbac.js';
import { verifiedEmail } from '../auth/account-links.js';
import {
  hasStrong,
  newRecoveryCodes,
  recoveryHash,
  recoveryCodePattern,
  reauthenticate,
} from '../auth/factor-policy.js';
import { newTotp, sealSecret, openSecret, acceptedStep } from '../auth/totp.js';
import { passwordField } from './lifecycle.js';
import { challengeError } from '../auth/advanced-challenges.js';

const token = z.string().regex(/^[\w-]{43}$/);
const code = z.string().regex(/^\d{6}$/);
const credentialId = z
  .string()
  .min(1)
  .max(2048)
  .regex(/^[A-Za-z0-9_-]+$/);
const responseSchema = z
  .object({
    id: credentialId,
    rawId: credentialId,
    type: z.literal('public-key'),
    response: z.object({}).passthrough(),
  })
  .passthrough();
const passwordOnly = z.object({ password: passwordField }).strict();
const label = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[^\u0000-\u001f\u007f]+$/);
const invalidFactor = () =>
  new HttpError(401, 'Verification failed. Check your code or authenticator and try again.');
const changed = () => new HttpError(409, 'Account security changed. Sign in and start again.');
const userHandle = (u) => Buffer.from(u._id, 'utf8').toString('base64url');
const algorithms = [-7, -257]; // ES256 and RS256; broadly interoperable.

export function advancedRoutes(ctx) {
  const { store, config, now, auth, limits, advanced, accountLinks } = ctx;
  const api = Router(),
    time = () => new Date(now());
  function requirePasskeys() {
    if (!config.passkeyAvailable)
      throw new HttpError(409, 'Passkeys need localhost or a trusted HTTPS domain. See README.');
  }
  async function sensitive(req, password) {
    if (!verifiedEmail(req.auth.user))
      throw new HttpError(403, 'Verify your email in Settings first.');
    await reauthenticate(ctx, req, password);
  }
  async function bound(req, kind, raw) {
    const row = await advanced.get(kind, raw);
    if (
      row.userId !== req.auth.user._id ||
      row.version !== req.auth.user.version ||
      row.binding !== req.auth.proof._id
    )
      throw challengeError();
    return row;
  }
  const ownerQuery = (user) => ({ _id: user._id, version: user.version });
  async function updateFactors(req, res, update, filter = {}, codes = null) {
    const user = req.auth.user;
    let result;
    try {
      result = await store.users.updateOne(
        { ...ownerQuery(user), ...filter },
        {
          ...update,
          $inc: { version: 1 },
          $push: { ...(update.$push ?? {}), ...event('Sign-in security updated', now()) },
        }
      );
    } catch (error) {
      if (error.code === 11000) throw new HttpError(409, 'This passkey is already registered.');
      throw error;
    }
    if (!result.matchedCount) throw changed();
    await store.sessions.deleteMany({ userId: user._id, ver: { $lte: user.version } });
    await auth.revoke(req, res);
    const type = {
      '/security/totp/confirm': 'factor.totp-confirm',
      '/security/totp/remove': 'factor.totp-remove',
      '/security/passkeys/confirm': 'factor.passkey-confirm',
      '/security/passkeys/remove': 'factor.passkey-remove',
      '/security/recovery-codes/rotate': 'factor.recovery-rotate',
    }[req.path];
    if (type) await ctx.audit.record(type, user._id, req);
    accountLinks.notify(user.email, 'notice-factor');
    res.json({ message: 'Sign-in security updated. Sign in again.', ...(codes ? { codes } : {}) });
  }
  function firstCodes(user) {
    return hasStrong(user) ? null : newRecoveryCodes(config);
  }
  api.get('/security', auth.required, (req, res) => {
    const u = req.auth.user;
    res.json({
      totpEnabled: Boolean(u.totp?.encrypted),
      passkeys: (u.passkeys ?? []).map(
        ({ id, label, createdAt, lastUsedAt, deviceType, backedUp }) => ({
          id,
          label,
          createdAt,
          lastUsedAt,
          deviceType,
          backedUp,
        })
      ),
      recoveryCodesRemaining: u.recoveryCodeHashes?.length ?? 0,
      hasStrong: hasStrong(u),
      passkeyAvailable: config.passkeyAvailable,
      emailTwoFactor: u.emailTwoFactor === true,
      emailVerified: verifiedEmail(u),
    });
  });
  api.post(
    '/security/totp/start',
    auth.required,
    limits.byIp('factor-setup', 10),
    async (req, res) => {
      const { password } = body(req, passwordOnly);
      await sensitive(req, password);
      const user = req.auth.user;
      await limits.consume('factor-setup', user._id, 8, 900);
      const otp = newTotp(user.email);
      const { raw } = await advanced.create('totp-enroll', {
        userId: user._id,
        version: user.version,
        binding: req.auth.proof._id,
        encrypted: sealSecret(config, user._id, otp.secret.base32),
      });
      const qr = await QRCode.toDataURL(otp.toString(), {
        width: 224,
        margin: 2,
        errorCorrectionLevel: 'M',
      });
      res.json({ setupToken: raw, secret: otp.secret.base32, qr, expiresIn: 300 });
    }
  );
  api.post(
    '/security/totp/confirm',
    auth.required,
    limits.byIp('factor-verify', 20),
    async (req, res) => {
      const data = body(req, z.object({ setupToken: token, code }).strict());
      const user = req.auth.user,
        row = await bound(req, 'totp-enroll', data.setupToken);
      await limits.consume('factor-confirm', user._id, 15, 900);
      await advanced.attempt(row);
      const step = acceptedStep(openSecret(config, user._id, row.encrypted), data.code, now());
      if (step === null) throw invalidFactor();
      await advanced.consume(row);
      const backup = firstCodes(user);
      await updateFactors(
        req,
        res,
        {
          $set: {
            totp: { encrypted: row.encrypted, lastStep: step, createdAt: time() },
            ...(backup ? { recoveryCodeHashes: backup.hashes } : {}),
          },
        },
        {},
        backup?.codes
      );
    }
  );
  api.post(
    '/security/totp/remove',
    auth.required,
    limits.byIp('factor-setup', 10),
    async (req, res) => {
      const { password } = body(req, passwordOnly);
      await sensitive(req, password);
      if (!req.auth.user.totp?.encrypted) throw new HttpError(404, 'Authenticator not configured.');
      if (!req.auth.user.passkeys?.length)
        throw new HttpError(
          409,
          'Add a passkey before removing your last strong sign-in method. You can replace your authenticator instead.'
        );
      await updateFactors(req, res, { $unset: { totp: '' } });
    }
  );
  api.post(
    '/security/recovery-codes/rotate',
    auth.required,
    limits.byIp('factor-setup', 10),
    async (req, res) => {
      const { password } = body(req, passwordOnly);
      await sensitive(req, password);
      const user = req.auth.user;
      if (!hasStrong(user)) throw new HttpError(409, 'Set up an authenticator or passkey first.');
      await limits.consume('backup-rotate', user._id, 4, 3600);
      const backup = newRecoveryCodes(config);
      await updateFactors(
        req,
        res,
        { $set: { recoveryCodeHashes: backup.hashes } },
        {},
        backup.codes
      );
    }
  );
  api.post('/mfa/totp', limits.byIp('strong-verify', 25), async (req, res) => {
    const data = body(req, z.object({ code }).strict());
    const { row, user } = await advanced.pending(req);
    if (!user.totp?.encrypted) throw invalidFactor();
    const guard = limits.byAccount('strong-factor', user._id);
    await guard.check();
    await advanced.attempt(row);
    const step = acceptedStep(
      openSecret(config, user._id, user.totp.encrypted),
      data.code,
      now(),
      user.totp.lastStep
    );
    if (step === null) {
      try {
        await guard.fail();
      } finally {
        await ctx.audit.failure('factor.failed', user._id, req, 'totp');
      }
      throw invalidFactor();
    }
    await advanced.consume(row);
    const saved = await store.users.updateOne(
      { ...ownerQuery(user), 'totp.lastStep': { $lt: step } },
      { $set: { 'totp.lastStep': step }, $push: event('Signed in with authenticator', now()) }
    );
    if (!saved.matchedCount) throw invalidFactor();
    await guard.clear();
    await auth.issue(res, user, 'totp', req);
    res.json({ next: 'dashboard' });
  });
  api.post('/mfa/recovery', limits.byIp('strong-verify', 25), async (req, res) => {
    const data = body(req, z.object({ code: z.string().regex(recoveryCodePattern) }).strict());
    const { row, user } = await advanced.pending(req);
    const guard = limits.byAccount('strong-factor', user._id);
    await guard.check();
    await advanced.attempt(row);
    const hash = recoveryHash(config, data.code);
    if (!user.recoveryCodeHashes?.includes(hash)) {
      try {
        await guard.fail();
      } finally {
        await ctx.audit.failure('factor.failed', user._id, req, 'recovery-code');
      }
      throw invalidFactor();
    }
    await advanced.consume(row);
    const saved = await store.users.updateOne(
      { ...ownerQuery(user), recoveryCodeHashes: hash },
      { $pull: { recoveryCodeHashes: hash }, $push: event('Signed in with a backup code', now()) }
    );
    if (!saved.matchedCount) throw invalidFactor();
    await guard.clear();
    await auth.issue(res, user, 'recovery-code', req);
    res.json({ next: 'dashboard' });
  });

  api.post(
    '/security/passkeys/start',
    auth.required,
    limits.byIp('factor-setup', 10),
    async (req, res) => {
      requirePasskeys();
      const { password, label: name } = body(
        req,
        z.object({ password: passwordField, label }).strict()
      );
      await sensitive(req, password);
      const u = req.auth.user;
      if ((u.passkeys?.length ?? 0) >= 8)
        throw new HttpError(409, 'Remove an unused passkey before adding another (maximum eight).');
      await limits.consume('factor-setup', u._id, 8, 900);
      const options = await generateRegistrationOptions({
        rpName: 'Keyhaven',
        rpID: config.rpId,
        userName: u.email,
        userDisplayName: u.name,
        userID: new Uint8Array(Buffer.from(u._id, 'utf8')),
        attestationType: 'none',
        timeout: 120000,
        authenticatorSelection: {
          residentKey: 'required',
          requireResidentKey: true,
          userVerification: 'required',
        },
        supportedAlgorithmIDs: algorithms,
        excludeCredentials: (u.passkeys ?? []).map((p) => ({ id: p.id, transports: p.transports })),
      });
      const { raw } = await advanced.create('passkey-enroll', {
        userId: u._id,
        version: u.version,
        binding: req.auth.proof._id,
        challenge: options.challenge,
        label: name,
      });
      res.json({ options, setupToken: raw });
    }
  );
  api.post(
    '/security/passkeys/confirm',
    auth.required,
    limits.byIp('factor-verify', 20),
    async (req, res) => {
      requirePasskeys();
      const data = body(req, z.object({ setupToken: token, response: responseSchema }).strict());
      const u = req.auth.user,
        row = await bound(req, 'passkey-enroll', data.setupToken);
      await advanced.consume(row); // each challenge is single use even if the verification fails.
      let verified;
      try {
        verified = await verifyRegistrationResponse({
          response: data.response,
          expectedChallenge: row.challenge,
          expectedOrigin: config.origin,
          expectedRPID: config.rpId,
          requireUserPresence: true,
          requireUserVerification: true,
          supportedAlgorithmIDs: algorithms,
        });
      } catch {
        throw invalidFactor();
      }
      if (!verified.verified || !verified.registrationInfo.userVerified) throw invalidFactor();
      const { credential, credentialDeviceType, credentialBackedUp } = verified.registrationInfo;
      const backup = firstCodes(u);
      const allowedTransports = ['usb', 'nfc', 'ble', 'internal', 'hybrid', 'smart-card'];
      const passkey = {
        id: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter,
        transports: (credential.transports ?? []).filter((t) => allowedTransports.includes(t)),
        label: row.label,
        createdAt: time(),
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
      };
      await updateFactors(
        req,
        res,
        {
          $push: { passkeys: passkey },
          ...(backup ? { $set: { recoveryCodeHashes: backup.hashes } } : {}),
        },
        { 'passkeys.id': { $ne: credential.id } },
        backup?.codes
      );
    }
  );
  api.post(
    '/security/passkeys/remove',
    auth.required,
    limits.byIp('factor-setup', 10),
    async (req, res) => {
      const { password, id } = body(
        req,
        z.object({ password: passwordField, id: credentialId }).strict()
      );
      await sensitive(req, password);
      const u = req.auth.user;
      if (!u.passkeys?.some((p) => p.id === id)) throw new HttpError(404, 'Passkey not found.');
      if (u.passkeys.length <= 1 && !u.totp?.encrypted)
        throw new HttpError(
          409,
          'Add another strong sign-in method before removing your last passkey.'
        );
      await updateFactors(req, res, { $pull: { passkeys: { id } } }, { 'passkeys.id': id });
    }
  );
  api.post('/passkey/login/start', limits.byIp('passkey-start', 15), async (req, res) => {
    requirePasskeys();
    body(req, z.object({}).strict());
    let pending = null;
    try {
      pending = await advanced.pending(req);
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 401)) throw e;
    }
    if (pending && !pending.user.passkeys?.length)
      throw new HttpError(409, 'No passkeys are configured for this sign-in.');
    const options = await generateAuthenticationOptions({
      rpID: config.rpId,
      userVerification: 'required',
      timeout: 120000,
      ...(pending
        ? {
            allowCredentials: pending.user.passkeys.map((p) => ({
              id: p.id,
              transports: p.transports,
            })),
          }
        : { allowCredentials: [] }),
    });
    const old = auth.webToken(req);
    if (old) await store.securityChallenges.deleteOne({ _id: advanced.key('passkey-login', old) });
    const { raw } = await advanced.create('passkey-login', {
      challenge: options.challenge,
      pendingId: pending?.row._id ?? null,
      userId: pending?.user._id ?? null,
      version: pending?.user.version ?? null,
    });
    auth.setWeb(res, raw);
    res.json({ options });
  });
  api.post('/passkey/login/verify', limits.byIp('strong-verify', 25), async (req, res) => {
    requirePasskeys();
    const { response } = body(req, z.object({ response: responseSchema }).strict());
    const row = await advanced.get('passkey-login', auth.webToken(req));
    let pending = null;
    if (row.pendingId) {
      pending = await advanced.pending(req);
      if (
        pending.row._id !== row.pendingId ||
        pending.user._id !== row.userId ||
        pending.user.version !== row.version
      )
        throw challengeError();
    }
    await advanced.consume(row);
    auth.clearWeb(res);
    const user = await store.users.findOne({
      'passkeys.id': response.id,
      ...(pending ? ownerQuery(pending.user) : {}),
    });
    const key = user?.passkeys?.find((p) => p.id === response.id);
    if (
      !key ||
      isSuspended(user) ||
      ((!pending || response.response.userHandle != null) &&
        response.response.userHandle !== userHandle(user))
    )
      throw invalidFactor();
    const guard = limits.byAccount('strong-factor', user._id);
    await guard.check();
    if (pending) await advanced.attempt(pending.row);
    let result;
    try {
      result = await verifyAuthenticationResponse({
        response,
        expectedChallenge: row.challenge,
        expectedOrigin: config.origin,
        expectedRPID: config.rpId,
        requireUserVerification: true,
        credential: {
          id: key.id,
          publicKey: new Uint8Array(Buffer.from(key.publicKey, 'base64url')),
          counter: key.counter,
          transports: key.transports,
        },
      });
    } catch {
      try {
        await guard.fail();
      } finally {
        await ctx.audit.failure('factor.failed', user._id, req, 'passkey');
      }
      throw invalidFactor();
    }
    if (!result.verified || !result.authenticationInfo.userVerified) {
      try {
        await guard.fail();
      } finally {
        await ctx.audit.failure('factor.failed', user._id, req, 'passkey');
      }
      throw invalidFactor();
    }
    if (pending) await advanced.consume(pending.row);
    const saved = await store.users.updateOne(
      { ...ownerQuery(user), passkeys: { $elemMatch: { id: key.id, counter: key.counter } } },
      {
        $set: {
          'passkeys.$.counter': result.authenticationInfo.newCounter,
          'passkeys.$.lastUsedAt': time(),
          'passkeys.$.backedUp': result.authenticationInfo.credentialBackedUp,
        },
        $push: event('Signed in with passkey', now()),
      }
    );
    if (!saved.matchedCount) throw invalidFactor();
    await guard.clear();
    await auth.revoke(req, res);
    await auth.issue(res, user, 'passkey', req);
    res.json({ next: 'dashboard' });
  });
  return api;
}
