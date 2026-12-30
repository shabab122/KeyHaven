import { HttpError } from '../http.js';
import { verifyPassword } from './hashes.js';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { lookup } from './secrets.js';

export const hasStrong = (u) => Boolean(u?.totp?.encrypted || u?.passkeys?.length);
export const hasMfa = (u) => hasStrong(u) || u?.emailTwoFactor === true;
export const strongMethods = (u) => [
  ...(u.totp?.encrypted ? ['totp'] : []),
  ...(u.passkeys?.length ? ['passkey'] : []),
  ...(u.recoveryCodeHashes?.length ? ['recovery'] : []),
];
export const recoveryCodePattern = /^[A-Za-z0-9_-]{22}$/;
export function newRecoveryCodes(config) {
  const codes = Array.from({ length: 8 }, () => randomBytes(16).toString('base64url'));
  return { codes, hashes: codes.map((code) => recoveryHash(config, code)) };
}
export const recoveryHash = (config, code) => lookup(config, 'backup-code', code);
export function digestMatches(a, b) {
  return (
    /^[a-f0-9]{64}$/.test(a ?? '') &&
    /^[a-f0-9]{64}$/.test(b ?? '') &&
    timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'))
  );
}
export async function reauthenticate(ctx, req, password) {
  const { user, proof } = req.auth;
  const { limits, now } = ctx;
  const guard = limits.byAccount('password', user.email);
  await guard.check();
  if (!(await verifyPassword(password, user.passwordHash))) {
    try {
      await guard.fail();
    } finally {
      await ctx.audit.record('reauth.failed', user._id, req, 'password');
    }
    throw new HttpError(401, 'Current password is incorrect.');
  }
  const accepted = hasStrong(user) ? ['totp', 'passkey', 'recovery-code'] : ['email-otp'];
  if (hasMfa(user) && (!accepted.includes(proof.method) || now() / 1000 - proof.iat > 300))
    throw new HttpError(
      403,
      'Sign out and sign in using your existing verification method again, then retry within five minutes.'
    );
  await guard.clear();
}
