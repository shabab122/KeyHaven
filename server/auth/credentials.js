import { parseCookie } from 'cookie';
import { lookup, randomId } from './secrets.js';
import { HttpError } from '../http.js';

export function makeCredentials({ store, config, now }) {
  const cookieOptions = { httpOnly: true, secure: config.secure, sameSite: 'strict', path: '/' };
  const prefix = config.secure ? '__Host-kh_' : 'kh_';
  const authName = prefix + 'auth';
  const cookie = (req, name) => parseCookie(req.get('Cookie') ?? '')[name];

  async function issue(res, user, method) {
    const iat = Math.floor(now() / 1000);
    const exp = iat + config.sessionSeconds;
    const id = randomId();
    // Only the browser holds the raw random ID.
    await store.sessions.insertOne({
      _id: lookup(config, 'session', id),
      userId: user._id,
      ver: user.version,
      method,
      iat,
      expiresAt: new Date(exp * 1000),
    });
    res.cookie(authName, id, { ...cookieOptions, maxAge: config.sessionSeconds * 1000 });
  }

  async function read(req) {
    const token = cookie(req, authName);
    if (!token || !/^[\w-]{43}$/.test(token)) return null;
    return store.sessions.findOne({
      _id: lookup(config, 'session', token),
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
    res.clearCookie(authName, cookieOptions);
  }
  return { issue, identify, required, revoke };
}

export function accountView({ user, proof }, mode) {
  // Explicit allowlist. Never serialize the user document to the client.
  return {
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    mode,
    method: proof.method,
    issuedAt: new Date(proof.iat * 1000),
    expiresAt: proof.expiresAt,
    events: user.events,
  };
}
