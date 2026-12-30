import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { makeCredentials } from '../server/auth/credentials.js';
import { makeAdvancedChallenges } from '../server/auth/advanced-challenges.js';
import { makeEmailOtp } from '../server/auth/email-otp.js';
import { lookup, randomId } from '../server/auth/secrets.js';

test('credentials reject suspended and stale accounts at issuance and every subsequent request', async () => {
  const stamp = Date.UTC(2026, 11, 31);
  const config = {
    lookupKey: randomBytes(32),
    secure: false,
    sessionSeconds: 1800,
    idleSeconds: 900,
    challengeSeconds: 300,
  };
  let user = { _id: randomId(), version: 1 };
  const rows = new Map();
  const store = {
    users: {
      async findOne(query) {
        if (
          query._id !== user._id ||
          query.version !== user.version ||
          ('disabledAt' in query && user.disabledAt != null)
        )
          return null;
        return structuredClone(user);
      },
    },
    sessions: {
      async insertOne(row) {
        rows.set(row._id, row);
      },
      async findOne(query) {
        return rows.get(query._id) ?? null;
      },
    },
  };
  const audit = { signedIn: async () => {} };
  const auth = makeCredentials({ store, config, now: () => stamp, audit });
  let raw;
  const res = {
    clearCookie() {},
    cookie(name, value) {
      if (name === 'kh_auth') raw = value;
    },
  };
  const req = {
    get(name) {
      return name.toLowerCase() === 'cookie' ? 'kh_auth=' + raw : 'Chrome/120 Linux';
    },
  };
  await auth.issue(res, user, 'password', req);
  assert.equal((await auth.identify(req)).user._id, user._id);
  const old = structuredClone(user);
  user = { ...user, disabledAt: new Date(stamp), version: 2 };
  assert.equal(await auth.identify(req), null);
  await assert.rejects(auth.issue(res, user, 'password', req), { status: 401 });
  await assert.rejects(auth.issue(res, old, 'password', req), { status: 401 });
  user = { ...user, disabledAt: null, version: 3 };
  assert.equal(await auth.identify(req), null);
  await auth.issue(res, user, 'password', req);
  assert.equal((await auth.identify(req)).user.version, 3);
  // Even a maintenance operation that forgot to change version must deny access.
  user.disabledAt = new Date(stamp);
  assert.equal(await auth.identify(req), null);
});
test('pending strong MFA and email OTP reject suspended identities', async () => {
  const now = () => Date.UTC(2026, 11, 31),
    config = { lookupKey: randomBytes(32) };
  const raw = randomId();
  const enrolled = {
    _id: randomId(),
    version: 1,
    totp: { encrypted: 'private' },
    disabledAt: new Date(now()),
  };
  const emailUser = { ...enrolled, totp: null, emailTwoFactor: true };
  const auth = { stepToken: () => raw };
  const store = {
    users: { findOne: async () => enrolled },
    securityChallenges: { findOne: async () => ({ userId: enrolled._id, version: 1 }) },
  };
  const advanced = makeAdvancedChallenges({ store, config, now, auth });
  assert.equal(await advanced.status({}), null);
  await assert.rejects(advanced.pending({}), { status: 401 });
  const otp = makeEmailOtp({
    store: {
      users: { findOne: async () => emailUser },
      challenges: {
        findOne: async () => ({
          userId: emailUser._id,
          version: 1,
          tokenHash: lookup(config, 'step', raw),
        }),
      },
    },
    config,
    now,
    auth,
    limits: {},
    sendMail: async () => {},
    audit: {},
  });
  assert.equal(await otp.loginStatus({}), null);
});
