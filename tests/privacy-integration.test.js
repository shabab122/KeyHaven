import test from 'node:test';
import assert from 'node:assert/strict';
import { registered, browserClient, credentials, dummy } from './fixture.js';
import { initStore } from '../server/db/store.js';
import { sweepDeletions } from '../server/privacy/deletion.js';

test('privacy API owner scope, fresh password, export, session revocation and durable MongoDB cleanup', async (t) => {
  const f = await registered(t);
  const anonymous = browserClient(f.origin),
    second = browserClient(f.origin);
  assert.equal(
    (await anonymous.post('/api/privacy/export', { password: dummy.password })).status,
    401
  );
  assert.equal((await f.c.post('/api/login', credentials)).status, 200);
  assert.equal((await second.post('/api/login', credentials)).status, 200);
  const users = f.db.collection('users'),
    owner = await users.findOne({ email: dummy.email });
  assert.equal(
    (await f.c.post('/api/privacy/preferences', { maskEmail: true, userId: 'other' })).status,
    400
  );
  assert.equal((await f.c.post('/api/privacy/preferences', { maskEmail: true })).status, 200);
  assert.equal((await second.get('/api/me')).json.privacy.maskEmail, true);
  await f.db
    .collection('auditEvents')
    .insertOne({
      _id: 'other',
      userId: 'other-owner',
      label: 'Other account',
      expiresAt: new Date(f.now() + 1000000),
      at: new Date(f.now()),
    });
  const result = await f.c.post('/api/privacy/export', { password: dummy.password });
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.match(result.headers.get('content-disposition'), /attachment/);
  assert.equal(result.json.profile.email, dummy.email);
  assert.equal(result.json.privacy.maskEmail, true);
  assert.doesNotMatch(JSON.stringify(result.json), /Other account|passwordHash|tokenHash|secret/);
  assert.equal(
    (await f.c.post('/api/privacy/delete', { password: dummy.password, confirmation: 'wrong' }))
      .status,
    400
  );
  assert.equal((await f.c.post('/api/privacy/export', { password: 'wrong password' })).status, 401);
  f.advance(301);
  assert.equal((await f.c.post('/api/privacy/export', { password: dummy.password })).status, 403);
  assert.equal((await f.c.post('/api/login', credentials)).status, 200);
  assert.equal(
    (
      await f.c.post('/api/privacy/delete', {
        password: dummy.password,
        confirmation: 'DELETE MY ACCOUNT',
      })
    ).status,
    202
  );
  assert.equal((await second.get('/api/me')).status, 401);
  assert.equal((await anonymous.post('/api/login', credentials)).status, 401);
  const pending = await users.findOne({ _id: owner._id });
  assert.ok(pending.deletionRequestedAt);
  const store = await initStore(f.db);
  assert.equal(await sweepDeletions(store, f.now), 0);
  f.advance(61);
  assert.equal(await sweepDeletions(store, f.now), 1);
  assert.equal(await users.findOne({ _id: owner._id }), null);
  for (const collection of [
    'sessions',
    'emailChallenges',
    'securityChallenges',
    'auditEvents',
    'accountLinks',
  ])
    assert.equal(await f.db.collection(collection).countDocuments({ userId: owner._id }), 0);
  assert.equal(await f.db.collection('auditEvents').countDocuments({ userId: 'other-owner' }), 1);
  assert.equal(await sweepDeletions(store, f.now), 0);
});
