import test from 'node:test';
import assert from 'node:assert/strict';
import { TOTP, Secret } from 'otpauth';
import { registered, browserClient, credentials, dummy, waitLink } from './fixture.js';
import { initStore } from '../server/db/store.js';
import { makeAudit } from '../server/auth/audit.js';
import { setAdministrator } from '../server/auth/admin-actions.js';

const code = (secret, now) =>
  new TOTP({
    secret: Secret.fromBase32(secret),
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
  }).generate({ timestamp: now });
const password = dummy.password;
async function extraAccount(f, email) {
  const c = browserClient(f.origin),
    start = f.mail.sent.length;
  assert.equal((await c.post('/api/register', { email })).status, 202);
  const { token } = await waitLink(f.mail, 'register', start);
  assert.equal(
    (await c.post('/api/register/complete', { token, name: 'Test Account', password })).status,
    201
  );
  return c;
}
async function enroll(f, c, email) {
  assert.equal((await c.post('/api/login', { email, password })).status, 200);
  const start = await c.post('/api/security/totp/start', { password });
  assert.equal(start.status, 200, JSON.stringify(start.json));
  const { secret, setupToken } = start.json;
  const confirmed = await c.post('/api/security/totp/confirm', {
    setupToken,
    code: code(secret, f.now()),
  });
  assert.equal(confirmed.status, 200);
  return { secret, codes: confirmed.json.codes };
}
async function loginTotp(f, c, email, secret) {
  assert.equal((await c.post('/api/login', { email, password })).status, 202);
  assert.equal((await c.post('/api/mfa/totp', { code: code(secret, f.now()) })).status, 200);
}
async function operator(f, email, operation) {
  const ctx = { store: await initStore(f.db), config: f.config, now: f.now };
  ctx.audit = makeAudit(ctx);
  return setAdministrator(ctx, await ctx.store.users.findOne({ email }), operation);
}
async function makeAdmin(f) {
  assert.equal((await f.c.get('/api/admin/overview')).status, 401);
  await assert.rejects(operator(f, dummy.email, 'grant'), { status: 409 });
  const factors = await enroll(f, f.c, dummy.email);
  await operator(f, dummy.email, 'grant');
  f.advance(31);
  await loginTotp(f, f.c, dummy.email, factors.secret);
  assert.equal((await f.c.get('/api/me')).json.role, 'admin');
  return factors;
}
async function row(f, email) {
  const result = await f.c.get('/api/admin/users?q=' + encodeURIComponent(email));
  assert.equal(result.status, 200);
  return result.json.users.find((x) => x.email === email);
}
async function action(f, email, type, extra = {}) {
  const r = await row(f, email);
  return f.c.post('/api/admin/account', {
    id: r.id,
    version: r.version,
    action: type,
    password,
    ...extra,
  });
}

test('real MongoDB: admin provisioning, account suspension, restore, session invalidation and audit', async (t) => {
  const f = await registered(t);
  await makeAdmin(f);
  const other = 'ordinary@example.test',
    c = await extraAccount(f, other);
  assert.equal((await c.post('/api/login', { email: other, password })).status, 200);
  assert.equal((await c.get('/api/me')).json.role, 'user');
  assert.equal((await c.get('/api/admin/users')).status, 403);
  const start = f.mail.sent.length;
  await c.post('/api/password/forgot', { email: other });
  const { token } = await waitLink(f.mail, 'reset', start);
  const before = await row(f, other);
  assert.equal(before.role, 'user');
  assert.equal(before.status, 'active');
  assert.equal(before.passwordHash, undefined);
  assert.equal((await action(f, dummy.email, 'account.suspend')).status, 404);
  assert.equal((await action(f, other, 'role.change', { role: 'admin' })).status, 400);
  assert.equal((await action(f, other, 'account.suspend')).status, 200);
  assert.equal((await c.get('/api/me')).status, 401);
  assert.equal((await c.post('/api/login', { email: other, password })).status, 401);
  assert.equal((await c.post('/api/password/reset/inspect', { token })).status, 409);
  assert.equal((await row(f, other)).status, 'suspended');
  assert.equal(
    (
      await f.c.post('/api/admin/account', {
        id: before.id,
        version: before.version,
        action: 'account.restore',
        password,
      })
    ).status,
    409
  );
  assert.equal((await action(f, other, 'account.restore')).status, 200);
  assert.equal((await c.get('/api/me')).status, 401);
  assert.equal((await c.post('/api/login', { email: other, password })).status, 200);
  assert.equal((await action(f, other, 'sessions.revoke')).status, 200);
  assert.equal((await c.get('/api/me')).status, 401);
  const logs = (await f.c.get('/api/admin/activity')).json.events;
  for (const type of ['admin.grant', 'account.suspend', 'account.restore', 'sessions.revoke'])
    assert.ok(logs.some((item) => item.action === type));
  assert.equal((await c.post('/api/login', { email: other, password })).status, 200);
  assert.ok(
    (await c.get('/api/activity?filter=alerts')).json.events.some(
      (item) => item.type === 'admin.restored'
    )
  );
  await operator(f, dummy.email, 'revoke');
  assert.equal((await f.c.get('/api/admin/overview')).status, 401);
});
test('real MongoDB: role changes revoke sessions, auditors are read-only, backup/freshness boundaries', async (t) => {
  const f = await registered(t);
  const adminFactors = await makeAdmin(f);
  const email = 'auditor@example.test',
    c = await extraAccount(f, email);
  assert.equal((await action(f, email, 'role.change', { role: 'auditor' })).status, 409);
  const factors = await enroll(f, c, email);
  f.advance(31);
  await loginTotp(f, c, email, factors.secret);
  assert.equal((await action(f, email, 'role.change', { role: 'auditor' })).status, 200);
  assert.equal((await c.get('/api/me')).status, 401);
  f.advance(31);
  await loginTotp(f, c, email, factors.secret);
  assert.equal((await c.get('/api/admin/overview')).status, 200);
  assert.equal((await c.get('/api/admin/activity')).status, 200);
  assert.equal((await c.get('/api/admin/users')).status, 403);
  assert.equal((await c.post('/api/admin/account', {})).status, 403);
  // Suspended pending factor proof cannot be reused, even after restoration.
  const pending = browserClient(f.origin);
  assert.equal((await pending.post('/api/login', { email, password })).status, 202);
  assert.equal((await action(f, email, 'account.suspend')).status, 200);
  assert.equal((await action(f, email, 'account.restore')).status, 200);
  assert.equal(
    (await pending.post('/api/mfa/totp', { code: code(factors.secret, f.now()) })).status,
    401
  );
  const backup = browserClient(f.origin);
  assert.equal((await backup.post('/api/login', credentials)).status, 202);
  assert.equal(
    (await backup.post('/api/mfa/recovery', { code: adminFactors.codes[0] })).status,
    200
  );
  assert.equal((await backup.get('/api/me')).json.role, 'admin');
  assert.equal((await backup.get('/api/admin/overview')).status, 403);
  f.advance(301);
  assert.equal((await action(f, email, 'role.change', { role: 'user' })).status, 403);
});
