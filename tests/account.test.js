import test from 'node:test';
import assert from 'node:assert/strict';
import { registered, browserClient, credentials, dummy } from './fixture.js';
import { algorithmOf } from '../server/auth/hashes.js';

for (const algorithm of ['bcrypt', 'argon2id', 'scrypt']) {
  test(algorithm + ': setting selects registration hash; session login and logout', async (t) => {
    const f = await registered(t, algorithm);
    const user = await f.db.collection('users').findOne({ email: dummy.email });
    assert.equal(algorithmOf(user.passwordHash), algorithm);
    assert.equal((await f.c.get('/api/me')).status, 401);
    const result = await f.c.post('/api/login', credentials);
    assert.equal(result.status, 200);
    assert.ok(f.c.cookies.has('kh_auth'));
    assert.match(
      result.freshCookies.find((x) => x.startsWith('kh_auth=')),
      /HttpOnly/
    );
    assert.match(
      result.freshCookies.find((x) => x.startsWith('kh_auth=')),
      /SameSite=Strict/
    );
    const me = await f.c.get('/api/me');
    assert.equal(me.status, 200);
    assert.equal(me.json.passwordHash, undefined);
    const stolen = browserClient(f.origin);
    stolen.cookies.set('kh_auth', f.c.cookies.get('kh_auth'));
    assert.equal((await f.c.post('/api/logout')).status, 204);
    assert.equal((await stolen.get('/api/me')).status, 401);
    assert.equal((await f.c.get('/dashboard')).status, 303);
  });
}
test('five wrong passwords lock the account for five minutes', async (t) => {
  const f = await registered(t);
  for (let i = 0; i < 5; i++) {
    const result = await f.c.post('/api/login', { ...credentials, password: 'a wrong password' });
    assert.equal(result.status, i === 4 ? 429 : 401);
  }
  assert.equal((await f.c.post('/api/login', credentials)).status, 429);
  f.advance(301);
  assert.equal((await f.c.post('/api/login', credentials)).status, 200);
  f.advance(1801);
  assert.equal((await f.c.get('/api/me')).status, 401);
});
test('request protection, password policy, duplicate registration and removed endpoints', async (t) => {
  const f = await registered(t);
  assert.equal(
    (await f.c.post('/api/login', credentials, { Origin: 'https://other.example' })).status,
    403
  );
  assert.equal(
    (await f.c.post('/api/login', credentials, { 'X-Keyhaven-Request': '0' })).status,
    403
  );
  assert.equal((await f.c.post('/api/register', { ...dummy, password: 'short' })).status, 400);
  assert.equal(
    (
      await f.c.post('/api/register/complete', {
        token: 'x'.repeat(43),
        name: dummy.name,
        password: 'short',
      })
    ).status,
    400
  );
  assert.equal((await f.c.post('/api/register', { email: dummy.email })).status, 202);
  assert.equal((await f.c.post('/api/login', credentials)).status, 200);
  for (const path of ['/api/2fa/verify']) assert.equal((await f.c.post(path)).status, 404);
  assert.equal((await f.c.get('/reset')).status, 200);
});

test('an original bcrypt account logs in when new accounts default to Argon2id', async (t) => {
  const f = await registered(t);
  const { default: bcrypt } = await import('bcrypt');
  const legacyHash = await bcrypt.hash(dummy.password, 10);
  await f.db.collection('users').updateOne(
    { email: dummy.email },
    {
      $set: { passwordHash: legacyHash, factor: null },
      $unset: { emailTwoFactor: '' },
    }
  );
  assert.equal((await f.c.post('/api/login', credentials)).status, 200);
  assert.equal((await f.c.get('/api/me')).json.algorithm, 'bcrypt');
});
