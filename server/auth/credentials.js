import { parseCookie } from 'cookie';
import { lookup, randomId } from './secrets.js';
import { HttpError } from '../http.js';
import { algorithmOf } from './hashes.js';

export function makeCredentials({ store, config, now }) {
  const options = { httpOnly: true, secure: config.secure, sameSite: 'strict', path: '/' };
  const prefix = config.secure ? '__Host-kh_' : 'kh_';
  const authName = prefix + 'auth';
  const stepName = prefix + 'step';
  const cookie = (req, name) => parseCookie(req.get('Cookie') ?? '')[name];
  const stepToken = (req) => {
    const raw = cookie(req, stepName);
    return /^[\w-]{43}$/.test(raw ?? '') ? raw : null;
  };
  const clearStep = (res) => res.clearCookie(stepName, options);
  function setStep(res, raw) {
    res.cookie(stepName, raw, { ...options, maxAge: config.challengeSeconds * 1000 });
  }
  async function issue(res, user, method) {
    const raw = randomId();
    const iat = Math.floor(now() / 1000);
    await store.sessions.insertOne({
      _id: lookup(config, 'session', raw),
      userId: user._id,
      ver: user.version,
      method,
      iat,
      expiresAt: new Date(now() + config.sessionSeconds * 1000),
    });
    clearStep(res);
    res.cookie(authName, raw, { ...options, maxAge: config.sessionSeconds * 1000 });
  }
  async function read(req) {
    const raw = cookie(req, authName);
    if (!/^[\w-]{43}$/.test(raw ?? '')) return null;
    return store.sessions.findOne({
      _id: lookup(config, 'session', raw),
      expiresAt: { $gt: new Date(now()) },
    });
  }
  async function identify(req) {
    const proof = await read(req);
    if (!proof) return null;
    const user = await store.users.findOne({ _id: proof.userId, version: proof.ver });
    return user ? { user, proof } : null;
  }
  async function required(req, res, next) {
    req.auth = await identify(req);
    if (!req.auth) throw new HttpError(401, 'Sign in again to continue.');
    next();
  }
  async function revoke(req, res) {
    const proof = await read(req);
    if (proof) await store.sessions.deleteOne({ _id: proof._id });
    const raw = stepToken(req);
    if (raw)
      await store.challenges.updateOne(
        { tokenHash: lookup(config, 'step', raw) },
        { $set: { status: 'cancelled' }, $unset: { codeHash: '' } }
      );
    res.clearCookie(authName, options);
    clearStep(res);
  }
  return { issue, identify, required, revoke, stepToken, setStep, clearStep };
}
export function accountView({ user, proof }) {
  // Allowlist account fields; never return password/OTP hashes.
  return {
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    twoFactor: user.emailTwoFactor === true,
    emailVerified: Boolean(user.emailVerifiedAt || user.emailTwoFactor === true),
    recoveryKeyConfigured: Boolean(user.recoveryKeyHash),
    algorithm: algorithmOf(user.passwordHash),
    method: proof.method,
    expiresAt: proof.expiresAt,
    events: user.events ?? [],
  };
}
