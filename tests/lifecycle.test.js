import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fixture,
  registered,
  enabled,
  browserClient,
  credentials,
  dummy,
  waitLink,
} from './fixture.js';
const freshPassword = 'velvet meadow compass 783';
const updatedEmail = 'maya-new@example.test';
const complete = (c, token, password = dummy.password) =>
  c.post('/api/register/complete', { token, name: dummy.name, password });

test('registration proves email before password selection; link is one-use and no account exists before confirmation', async (t) => {
  const f = await fixture();
  t.after(f.close);
  const c = browserClient(f.origin);
  assert.equal((await c.post('/api/register', dummy)).status, 400);
  assert.equal((await c.post('/api/register', { email: dummy.email })).status, 202);
  const { token, url } = await waitLink(f.mail, 'register');
  assert.equal(new URL(url).pathname, '/register');
  assert.equal(await f.db.collection('users').countDocuments(), 0);
  assert.equal((await c.post('/api/login', credentials)).status, 401);
  assert.equal((await c.post('/api/register/inspect', { token })).json.email, dummy.email);
  const row = await f.db.collection('accountLinks').findOne({ purpose: 'register' });
  assert.notEqual(row.tokenHash, token);
  assert.equal(row.token, undefined);
  assert.equal((await complete(c, token, 'short')).status, 400);
  const results = await Promise.all([complete(c, token), complete(c, token)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 400]);
  assert.equal(await f.db.collection('users').countDocuments(), 1);
  assert.equal((await c.get('/api/me')).status, 401);
  assert.equal((await c.post('/api/login', credentials)).status, 200);
  assert.equal((await c.get('/api/me')).json.emailVerified, true);
  assert.equal((await complete(c, token)).status, 400);
});

test('registration link expires and a replacement invalidates the earlier link', async (t) => {
  const f = await fixture();
  t.after(f.close);
  const c = browserClient(f.origin);
  await c.post('/api/register', { email: dummy.email });
  const old = await waitLink(f.mail, 'register');
  f.advance(61);
  const start = f.mail.sent.length;
  await c.post('/api/register', { email: dummy.email });
  const next = await waitLink(f.mail, 'register', start);
  assert.equal((await complete(c, old.token)).status, 400);
  f.advance(901);
  assert.equal((await complete(c, next.token)).status, 400);
  assert.equal(await f.db.collection('users').countDocuments(), 0);
});

test('forgot password response is generic; reset is one-time, invalidates sessions and old credentials', async (t) => {
  const f = await registered(t);
  await f.c.post('/api/login', credentials);
  const other = browserClient(f.origin);
  await other.post('/api/login', credentials);
  const unknown = await other.post('/api/password/forgot', { email: 'unknown@example.test' });
  const known = await other.post('/api/password/forgot', { email: dummy.email });
  assert.equal(known.status, 202);
  assert.deepEqual(unknown.json, known.json);
  const { token } = await waitLink(f.mail, 'reset');
  assert.equal(
    (await other.post('/api/password/reset/inspect', { token })).json.recoveryKeyRequired,
    false
  );
  const reset = browserClient(f.origin);
  assert.equal(
    (await reset.post('/api/password/reset', { token, password: freshPassword })).status,
    200
  );
  assert.equal((await f.c.get('/api/me')).status, 401);
  assert.equal((await other.get('/api/me')).status, 401);
  assert.equal((await reset.get('/api/me')).status, 401);
  assert.ok(
    [400, 409].includes(
      (await reset.post('/api/password/reset', { token, password: dummy.password })).status
    )
  );
  assert.equal((await reset.post('/api/login', credentials)).status, 401);
  assert.equal(
    (await reset.post('/api/login', { email: dummy.email, password: freshPassword })).status,
    200
  );
});

test('password change requires current password; revokes other sessions and outstanding reset links', async (t) => {
  const f = await registered(t);
  await f.c.post('/api/login', credentials);
  const other = browserClient(f.origin);
  await other.post('/api/login', credentials);
  await f.c.post('/api/password/forgot', { email: dummy.email });
  const { token } = await waitLink(f.mail, 'reset');
  assert.equal(
    (
      await f.c.post('/api/password/change', {
        password: 'wrong password',
        newPassword: freshPassword,
      })
    ).status,
    401
  );
  assert.equal(
    (await f.c.post('/api/password/change', { password: dummy.password, newPassword: 'short' }))
      .status,
    400
  );
  assert.equal(
    (
      await f.c.post('/api/password/change', {
        password: dummy.password,
        newPassword: freshPassword,
      })
    ).status,
    200
  );
  assert.equal((await f.c.get('/api/me')).status, 401);
  assert.equal((await other.get('/api/me')).status, 401);
  assert.ok(
    [400, 409].includes(
      (await f.c.post('/api/password/reset', { token, password: dummy.password })).status
    )
  );
  assert.equal(
    (await f.c.post('/api/login', { email: dummy.email, password: freshPassword })).status,
    200
  );
});

test('email changes require current password, original session, new inbox and invalidate old sessions', async (t) => {
  const f = await registered(t);
  await f.c.post('/api/login', credentials);
  const other = browserClient(f.origin);
  await other.post('/api/login', credentials);
  assert.equal(
    (await f.c.post('/api/account/change-email', { email: updatedEmail, password: 'incorrect' }))
      .status,
    401
  );
  assert.equal(
    (await f.c.post('/api/account/change-email', { email: updatedEmail, password: dummy.password }))
      .status,
    200
  );
  const { token } = await waitLink(f.mail, 'change');
  assert.equal(
    (await other.post('/api/account/confirm-email', { token, purpose: 'change' })).status,
    403
  );
  assert.equal((await f.c.get('/api/me')).json.email, dummy.email);
  assert.equal(
    (await f.c.post('/api/account/confirm-email', { token, purpose: 'change' })).status,
    200
  );
  assert.equal((await other.get('/api/me')).status, 401);
  assert.equal((await f.c.post('/api/login', credentials)).status, 401);
  assert.equal(
    (await f.c.post('/api/login', { email: updatedEmail, password: dummy.password })).status,
    200
  );
  assert.equal((await f.c.get('/api/me')).json.email, updatedEmail);
  assert.equal((await f.c.post('/api/account/profile', { name: 'Maya Akter' })).status, 200);
  assert.equal((await f.c.get('/api/me')).json.name, 'Maya Akter');
  assert.equal(
    (await f.c.post('/api/account/profile', { name: 'Maya Akter', role: 'admin' })).status,
    400
  );
});

test('legacy unverified v2.0 accounts still sign in but must prove email for recovery', async (t) => {
  const f = await registered(t);
  await f.db
    .collection('users')
    .updateOne({ email: dummy.email }, { $unset: { emailVerifiedAt: '' } });
  await f.c.post('/api/login', credentials);
  assert.equal((await f.c.get('/api/me')).json.emailVerified, false);
  await f.c.post('/api/password/forgot', { email: dummy.email });
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(
    f.mail.sent.some((m) => m.purpose === 'link-reset'),
    false
  );
  assert.equal((await f.c.post('/api/account/verify-email', {})).status, 200);
  const { token } = await waitLink(f.mail, 'verify');
  assert.equal(
    (await f.c.post('/api/account/confirm-email', { token, purpose: 'verify' })).status,
    200
  );
  assert.equal((await f.c.get('/api/me')).json.emailVerified, true);
});

test('email-code accounts require independent one-time recovery key; factor remains enabled after reset', async (t) => {
  const f = await enabled(t);
  f.advance(61);
  assert.equal((await f.c.post('/api/login', credentials)).status, 202);
  await f.c.post('/api/email/login/verify', { code: f.mail.sent.at(-1).code });
  const generated = await f.c.post('/api/account/recovery-key', { password: dummy.password });
  assert.equal(generated.status, 200);
  const key = generated.json.recoveryKey;
  assert.match(key, /^[\w-]{43}$/);
  assert.equal((await f.c.get('/api/me')).status, 401);
  const row = await f.db.collection('users').findOne({ email: dummy.email });
  assert.notEqual(row.recoveryKeyHash, key);
  await f.c.post('/api/password/forgot', { email: dummy.email });
  const { token } = await waitLink(f.mail, 'reset');
  assert.equal(
    (await f.c.post('/api/password/reset/inspect', { token })).json.recoveryKeyRequired,
    true
  );
  assert.equal(
    (await f.c.post('/api/password/reset', { token, password: freshPassword })).status,
    403
  );
  assert.equal(
    (
      await f.c.post('/api/password/reset', {
        token,
        password: freshPassword,
        recoveryKey: 'A'.repeat(43),
      })
    ).status,
    403
  );
  assert.equal(
    (await f.c.post('/api/password/reset', { token, password: freshPassword, recoveryKey: key }))
      .status,
    200
  );
  const updated = await f.db.collection('users').findOne({ email: dummy.email });
  assert.equal(updated.recoveryKeyHash, undefined);
  assert.equal(updated.emailTwoFactor, true);
  f.advance(61);
  assert.equal(
    (await f.c.post('/api/login', { email: dummy.email, password: freshPassword })).status,
    202
  );
  assert.equal((await f.c.get('/api/me')).status, 401);
  assert.equal(
    (await f.c.post('/api/email/login/verify', { code: f.mail.sent.at(-1).code })).status,
    200
  );
});

test('credential changes require recent MFA; failed link send cannot create an account', async (t) => {
  const f = await enabled(t);
  f.advance(61);
  await f.c.post('/api/login', credentials);
  await f.c.post('/api/email/login/verify', { code: f.mail.sent.at(-1).code });
  f.advance(301);
  assert.equal(
    (
      await f.c.post('/api/password/change', {
        password: dummy.password,
        newPassword: freshPassword,
      })
    ).status,
    403
  );
  assert.equal(
    (await f.c.post('/api/account/recovery-key', { password: dummy.password })).status,
    403
  );
  f.mail.fail = true;
  assert.equal((await f.c.post('/api/register', { email: 'new@example.test' })).status, 202);
  for (let i = 0; i < 100; i++) {
    const row = await f.db
      .collection('accountLinks')
      .findOne({ purpose: 'register', email: 'new@example.test' });
    if (row?.status === 'failed') break;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(
    (
      await f.db
        .collection('accountLinks')
        .findOne({ purpose: 'register', email: 'new@example.test' })
    ).status,
    'failed'
  );
  assert.equal(await f.db.collection('users').countDocuments({ email: 'new@example.test' }), 0);
});
