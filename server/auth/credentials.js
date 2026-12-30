import { parseCookie } from 'cookie';
import { lookup, randomId } from './secrets.js';
import { HttpError } from '../http.js';
import { algorithmOf } from './hashes.js';
import { isSuspended, roleOf, staffPermission } from './rbac.js';
import { privacyPreferences } from '../privacy/data.js';
import { hasMfa, hasStrong } from './factor-policy.js';

export function deviceLabel(ua = '') {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad/.test(ua)
      ? 'iOS'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Unknown device';
  return browser + ' · ' + os;
}
export function makeCredentials({ store, config, now, audit }) {
  const options = { httpOnly: true, secure: config.secure, sameSite: 'strict', path: '/' };
  const prefix = config.secure ? '__Host-kh_' : 'kh_';
  const authName = prefix + 'auth',
    stepName = prefix + 'step',
    webName = prefix + 'web';
  const cookie = (req, name) => parseCookie(req.get('Cookie') ?? '')[name];
  const readToken = (req, name) => {
    const raw = cookie(req, name);
    return /^[\w-]{43}$/.test(raw ?? '') ? raw : null;
  };
  const stepToken = (req) => readToken(req, stepName),
    webToken = (req) => readToken(req, webName);
  const clearStep = (res) => res.clearCookie(stepName, options);
  const clearWeb = (res) => res.clearCookie(webName, options);
  const clearAll = (res) => {
    res.clearCookie(authName, options);
    clearStep(res);
    clearWeb(res);
  };
  function setStep(res, raw) {
    res.cookie(stepName, raw, { ...options, maxAge: config.challengeSeconds * 1000 });
  }
  function setWeb(res, raw) {
    res.cookie(webName, raw, { ...options, maxAge: config.challengeSeconds * 1000 });
  }
  const activeQuery = (time = now()) => ({
    expiresAt: { $gt: new Date(time) },
    $or: [
      { lastSeenAt: { $gt: new Date(time - config.idleSeconds * 1000) } },
      {
        lastSeenAt: { $exists: false },
        iat: { $gt: Math.floor(time / 1000) - config.idleSeconds },
      },
    ],
  });
  async function issue(res, user, method, req, { signIn = true } = {}) {
    const current = await store.users.findOne(
      {
        _id: user._id,
        version: user.version,
        disabledAt: null,
        deletionRequestedAt: { $exists: false },
      },
      { projection: { _id: 1 } }
    );
    if (!current) throw new HttpError(401, 'Sign in again to continue.');
    const raw = randomId(),
      iat = Math.floor(now() / 1000);
    await store.sessions.insertOne({
      _id: lookup(config, 'session', raw),
      userId: user._id,
      ver: user.version,
      method,
      iat,
      device: deviceLabel(req?.get('User-Agent') ?? ''),
      lastSeenAt: new Date(now()),
      expiresAt: new Date(now() + config.sessionSeconds * 1000),
    });
    if (signIn) await audit.signedIn(user._id, req, method);
    clearStep(res);
    clearWeb(res);
    res.cookie(authName, raw, { ...options, maxAge: config.sessionSeconds * 1000 });
  }
  async function read(req) {
    const raw = readToken(req, authName);
    if (!raw) return null;
    return store.sessions.findOne({ _id: lookup(config, 'session', raw), ...activeQuery() });
  }
  async function identify(req) {
    const proof = await read(req);
    if (!proof) return null;
    const user = await store.users.findOne({ _id: proof.userId, version: proof.ver });
    if (!user || isSuspended(user)) return null;
    // Do not accept any legacy weak session if a strong factor has been enabled.
    if (hasStrong(user) && !['totp', 'passkey', 'recovery-code'].includes(proof.method))
      return null;
    const last = proof.lastSeenAt?.getTime() ?? proof.iat * 1000;
    if (now() - last >= 60000) {
      const touched = await store.sessions.updateOne(
        { _id: proof._id, ...activeQuery() },
        { $max: { lastSeenAt: new Date(now()) } }
      );
      if (!touched.matchedCount) return null;
      proof.lastSeenAt = new Date(now());
    }
    return { user, proof };
  }
  async function required(req, res, next) {
    req.auth = await identify(req);
    if (!req.auth) throw new HttpError(401, 'Sign in again to continue.');
    next();
  }
  async function revoke(req, res) {
    const proof = await read(req);
    if (proof) await store.sessions.deleteOne({ _id: proof._id });
    const raw = stepToken(req),
      web = webToken(req);
    if (raw) {
      await store.challenges.updateOne(
        { tokenHash: lookup(config, 'step', raw) },
        { $set: { status: 'cancelled' }, $unset: { codeHash: '' } }
      );
      await store.securityChallenges.deleteOne({ _id: lookup(config, 'advanced:login', raw) });
    }
    if (web)
      await store.securityChallenges.deleteOne({
        _id: lookup(config, 'advanced:passkey-login', web),
      });
    res.clearCookie(authName, options);
    clearStep(res);
    clearWeb(res);
  }
  // References are separate keyed digests, never actual cookie/session database IDs.
  const sessionRef = (id) => lookup(config, 'session-reference', id);
  return {
    issue,
    identify,
    required,
    revoke,
    clearAll,
    stepToken,
    setStep,
    clearStep,
    webToken,
    setWeb,
    clearWeb,
    activeQuery,
    sessionRef,
  };
}
export function accountView({ user, proof }, config) {
  return {
    name: user.name,
    privacy: privacyPreferences(user),
    role: roleOf(user),
    staffAccess: staffPermission({ user, proof }, 'overview'),
    email: user.email,
    createdAt: user.createdAt,
    twoFactor: user.emailTwoFactor === true,
    mfaEnabled: hasMfa(user),
    strongMfa: hasStrong(user),
    totpEnabled: Boolean(user.totp?.encrypted),
    passkeyCount: user.passkeys?.length ?? 0,
    recoveryCodesRemaining: user.recoveryCodeHashes?.length ?? 0,
    passkeyAvailable: config.passkeyAvailable,
    emailVerified: Boolean(user.emailVerifiedAt || user.emailTwoFactor === true),
    recoveryKeyConfigured: Boolean(user.recoveryKeyHash),
    algorithm: algorithmOf(user.passwordHash),
    method: proof.method,
    expiresAt: proof.expiresAt,
    lastSeenAt: proof.lastSeenAt ?? new Date(proof.iat * 1000),
    events: user.events ?? [],
  };
}
