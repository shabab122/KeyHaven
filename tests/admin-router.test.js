import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { randomId } from '../server/auth/secrets.js';
import { hashPassword } from '../server/auth/hashes.js';
import { adminRoutes } from '../server/routes/admin.js';
import { protectWrites, handleError, HttpError } from '../server/http.js';

test('HTTP admin routes enforce role, strong/fresh session, origin, strict action schema and directory projection', async (t) => {
  const now = Date.UTC(2026, 11, 31);
  const password = 'some lengthy test password';
  const admin = {
    _id: randomId(),
    role: 'admin',
    version: 1,
    emailVerifiedAt: new Date(now),
    totp: { encrypted: 'private-totp' },
    passwordHash: await hashPassword(password, 'argon2id'),
  };
  const target = {
    _id: randomId(),
    role: 'user',
    version: 1,
    email: 'user@example.test',
    name: 'Test Account',
    verified: true,
    strongMfa: false,
    passwordHash: 'sensitive-hash',
  };
  const identities = {
    admin: { user: admin, proof: { method: 'totp', iat: now / 1000 } },
    auditor: { user: { ...admin, role: 'auditor' }, proof: { method: 'passkey', iat: now / 1000 } },
    user: { user: { ...admin, role: 'user' }, proof: { method: 'totp', iat: now / 1000 } },
    weak: { user: admin, proof: { method: 'password', iat: now / 1000 } },
    backup: { user: admin, proof: { method: 'recovery-code', iat: now / 1000 } },
    stale: { user: admin, proof: { method: 'totp', iat: now / 1000 - 301 } },
  };
  let current = structuredClone(target);
  let lastPipeline;
  const audited = [];
  const app = express(),
    server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      })
  );
  const origin = 'http://127.0.0.1:' + server.address().port;
  const auth = {
    async identify(req) {
      return identities[req.get('x-test-identity')] ?? null;
    },
    async required(req, res, next) {
      req.auth = await auth.identify(req);
      if (!req.auth) throw new HttpError(401, 'Sign in');
      next();
    },
  };
  const limits = {
    byIp: () => (req, res, next) => next(),
    byAccount: () => ({ check: async () => {}, fail: async () => {}, clear: async () => {} }),
  };
  const store = {
    users: {
      async countDocuments() {
        return 1;
      },
      aggregate(pipeline) {
        lastPipeline = pipeline;
        return {
          async toArray() {
            return [current];
          },
        };
      },
      async findOne(filter) {
        return filter._id === current._id
          ? structuredClone(current)
          : filter._id === admin._id
            ? admin
            : null;
      },
      async updateOne(filter, update) {
        if (filter._id !== current._id || filter.version !== current.version)
          return { matchedCount: 0 };
        Object.assign(current, update.$set);
        current.version += update.$inc.version;
        return { matchedCount: 1 };
      },
    },
    sessions: {
      async deleteMany() {
        return { deletedCount: 1 };
      },
    },
    adminEvents: {
      async insertOne(row) {
        audited.push(row);
      },
      find() {
        return {
          sort() {
            return this;
          },
          limit() {
            return this;
          },
          async toArray() {
            return audited;
          },
        };
      },
    },
  };
  app.use(
    '/api',
    protectWrites(origin),
    express.json(),
    adminRoutes({ store, auth, limits, now: () => now, audit: { record: async () => {} } })
  );
  app.use(handleError);
  async function call(path, identity, body, requestOrigin = origin) {
    const response = await fetch(origin + '/api/admin/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'x-test-identity': identity ?? '',
        ...(body
          ? { origin: requestOrigin, 'x-keyhaven-request': '1', 'content-type': 'application/json' }
          : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, data: await response.json() };
  }
  const action = { id: target._id, version: 1, action: 'account.suspend', password };
  assert.equal((await call('overview', null)).status, 401);
  for (const identity of ['user', 'weak', 'backup'])
    assert.equal((await call('overview', identity)).status, 403);
  assert.equal((await call('overview', 'auditor')).status, 200);
  assert.equal((await call('activity', 'auditor')).status, 200);
  assert.equal((await call('users', 'auditor')).status, 403);
  assert.equal((await call('account', 'auditor', action)).status, 403);
  assert.equal((await call('account', 'stale', action)).status, 403);
  assert.equal((await call('account', 'admin', action, 'https://wrong.test')).status, 403);
  assert.equal(
    (await call('account', 'admin', { ...action, action: 'role.change', role: 'admin' })).status,
    400
  );
  assert.equal((await call('account', 'admin', { ...action, owner: 'admin' })).status, 400);
  assert.equal(
    (await call('account', 'admin', { ...action, password: 'wrong-password' })).status,
    401
  );
  const dir = await call('users?q=' + encodeURIComponent('a.*'), 'admin');
  assert.equal(dir.status, 200);
  assert.deepEqual(lastPipeline[0].$match.email, { $regex: '^a\\.\\*' });
  assert.equal(lastPipeline[2].$limit, 26);
  assert.equal(lastPipeline[3].$project.passwordHash, undefined);
  assert.equal(dir.data.users[0].passwordHash, undefined);
  assert.equal((await call('users?role=bad', 'admin')).status, 400);
  assert.equal((await call('activity?before=bad', 'admin')).status, 400);
  assert.equal((await call('account', 'admin', { ...action, id: admin._id })).status, 404);
  assert.equal((await call('account', 'admin', action)).status, 200);
  assert.equal(current.version, 2);
  assert.ok(current.disabledAt instanceof Date);
  assert.equal((await call('account', 'admin', action)).status, 409);
  const logs = await call('activity', 'auditor');
  assert.equal(logs.data.events.length, 1);
  assert.equal(logs.data.events[0].targetId, target._id);
  assert.ok(!JSON.stringify(logs).includes(password));
});
