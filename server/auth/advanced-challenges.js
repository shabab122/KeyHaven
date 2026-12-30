import { lookup, randomId } from './secrets.js';
import { HttpError } from '../http.js';
import { isSuspended } from './rbac.js';
import { hasStrong, strongMethods } from './factor-policy.js';

export const challengeError = () =>
  new HttpError(401, 'Verification expired or was already used. Start again.');
export function makeAdvancedChallenges({ store, config, now, auth }) {
  const collection = store.securityChallenges;
  const expiry = () => new Date(now() + 300000);
  const key = (kind, raw) => lookup(config, 'advanced:' + kind, raw);
  async function create(kind, data = {}) {
    const raw = randomId();
    const row = { _id: key(kind, raw), kind, ...data, attempts: 0, expiresAt: expiry() };
    await collection.insertOne(row);
    return { raw, row };
  }
  async function get(kind, raw) {
    if (!/^[\w-]{43}$/.test(raw ?? '')) throw challengeError();
    const row = await collection.findOne({
      _id: key(kind, raw),
      kind,
      expiresAt: { $gt: new Date(now()) },
    });
    if (!row) throw challengeError();
    return row;
  }
  async function consume(row) {
    const result = await collection.deleteOne({
      _id: row._id,
      kind: row.kind,
      expiresAt: { $gt: new Date(now()) },
    });
    if (!result.deletedCount) throw challengeError();
  }
  async function attempt(row) {
    const result = await collection.updateOne(
      { _id: row._id, kind: row.kind, expiresAt: { $gt: new Date(now()) }, attempts: { $lt: 5 } },
      { $inc: { attempts: 1 } }
    );
    if (!result.matchedCount) throw new HttpError(429, 'Too many attempts. Start again.');
  }
  async function beginLogin(res, user) {
    const { raw } = await create('login', { userId: user._id, version: user.version });
    auth.setStep(res, raw);
    return { next: 'advanced', methods: strongMethods(user) };
  }
  async function pending(req) {
    const row = await get('login', auth.stepToken(req));
    const user = await store.users.findOne({ _id: row.userId, version: row.version });
    if (!user || isSuspended(user) || !hasStrong(user)) throw challengeError();
    return { row, user };
  }
  async function status(req) {
    try {
      const { user } = await pending(req);
      return { kind: 'advanced', methods: strongMethods(user) };
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) return null;
      throw error;
    }
  }
  return { create, get, consume, attempt, beginLogin, pending, status, key };
}
