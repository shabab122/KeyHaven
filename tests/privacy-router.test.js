import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { privacyRoutes } from '../server/routes/privacy.js';
import { protectWrites, handleError, HttpError } from '../server/http.js';
import { hashPassword } from '../server/auth/hashes.js';
import { browserClient } from './fixture.js';

test('HTTP privacy routes enforce owner scope, strict input, same origin, fresh password and deletion response', async (t) => {
  const now = Date.UTC(2026, 11, 31),
    password = 'local test owner password';
  const owner = {
    _id: 'test-owner',
    version: 1,
    role: 'user',
    name: 'Test owner',
    email: 'owner@example.test',
    passwordHash: await hashPassword(password, 'argon2id'),
  };
  let method = 'password',
    age = 0,
    signedIn = true,
    revoked = false,
    cleared = false;
  const updates = [],
    reads = [],
    audited = [];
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
  const row = () => ({ user: structuredClone(owner), proof: { method, iat: now / 1000 - age } });
  const auth = {
    identify: async () => (signedIn && !owner.deletionRequestedAt ? row() : null),
    async required(req, res, next) {
      req.auth = await auth.identify(req);
      if (!req.auth) throw new HttpError(401, 'Sign in again.');
      next();
    },
    activeQuery: () => ({ expiresAt: { $gt: new Date(now) } }),
    revoke: async () => {
      revoked = true;
    },
    clearAll: () => {
      cleared = true;
    },
  };
  const collection = (name, data) => ({
    find(filter, options) {
      reads.push([name, filter, options]);
      return {
        sort() {
          return this;
        },
        limit() {
          return this;
        },
        async toArray() {
          return data;
        },
      };
    },
  });
  const store = {
    users: {
      updateOne: async (filter, update) => {
        updates.push([filter, update]);
        assert.equal(filter._id, owner._id);
        if (update.$set['privacy.maskEmail'] !== undefined)
          owner.privacy = { maskEmail: update.$set['privacy.maskEmail'] };
        else {
          Object.assign(owner, update.$set);
          owner.version++;
        }
        return { matchedCount: 1 };
      },
    },
    sessions: collection('sessions', [
      { iat: now / 1000, _id: 'private-session', userId: owner._id },
    ]),
    auditEvents: collection('audit', [
      { label: 'Own event', _id: 'private-audit', userId: owner._id },
    ]),
  };
  const limits = {
    byIp: () => (req, res, next) => next(),
    byAccount: () => ({
      check: async () => {},
      clear: async () => {},
      fail: async () => {},
    }),
  };
  const audit = {
    record: async (type, id) => {
      assert.equal(id, owner._id);
      audited.push(type);
    },
  };
  app.use(
    '/api',
    protectWrites(origin),
    express.json(),
    privacyRoutes({ auth, store, limits, audit, now: () => now }),
    handleError
  );
  const c = browserClient(origin);
  signedIn = false;
  assert.equal((await c.post('/api/privacy/preferences', { maskEmail: true })).status, 401);
  signedIn = true;
  assert.equal(
    (
      await c.post(
        '/api/privacy/preferences',
        { maskEmail: true },
        { origin: 'https://example.test' }
      )
    ).status,
    403
  );
  assert.equal(
    (await c.post('/api/privacy/preferences', { maskEmail: true, userId: 'other' })).status,
    400
  );
  assert.equal((await c.post('/api/privacy/preferences', { maskEmail: 'true' })).status, 400);
  assert.equal(
    (await c.post('/api/privacy/preferences', { maskEmail: true })).json.preferences.maskEmail,
    true
  );
  assert.equal((await c.post('/api/privacy/export', { password: 'wrong password' })).status, 401);
  age = 301;
  assert.equal((await c.post('/api/privacy/export', { password })).status, 403);
  age = 0;
  const exported = await c.post('/api/privacy/export', { password });
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get('content-disposition'), /attachment/);
  assert.equal(exported.headers.get('cache-control'), 'no-store');
  assert.equal(exported.json.profile.email, owner.email);
  assert.doesNotMatch(JSON.stringify(exported.json), /private-|passwordHash|test-owner/);
  assert.equal(reads.length, 2);
  assert.ok(
    reads.every(
      ([, filter, options]) => filter.userId === owner._id && options.projection._id === 0
    )
  );
  assert.equal(
    (await c.post('/api/privacy/delete', { password, confirmation: 'wrong' })).status,
    400
  );
  owner.role = 'auditor';
  assert.equal(
    (await c.post('/api/privacy/delete', { password, confirmation: 'DELETE MY ACCOUNT' })).status,
    403
  );
  owner.role = 'user';
  assert.equal(
    (await c.post('/api/privacy/delete', { password, confirmation: 'DELETE MY ACCOUNT' })).status,
    202
  );
  assert.equal(updates.length, 2);
  assert.equal(owner.version, 2);
  assert.ok(owner.disabledAt instanceof Date);
  assert.equal(revoked && cleared, true);
  assert.equal((await c.post('/api/privacy/export', { password })).status, 401);
  assert.ok(audited.includes('privacy.export'));
});
