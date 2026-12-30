import test from 'node:test';
import assert from 'node:assert/strict';
import { registered, enabled, browserClient, credentials, wrongCode, dummy } from './fixture.js';

const verify = (f, code) => f.c.post('/api/email/login/verify', { code });
test('enrollment confirms inbox; password alone cannot create a 2FA session; single-use code', async (t) => {
  const f = await registered(t);
  await f.c.post('/api/login', credentials);
  const other = browserClient(f.origin);
  await other.post('/api/login', credentials);
  assert.equal((await f.c.post('/api/email/enable')).status, 200);
  assert.equal((await f.c.get('/api/me')).json.twoFactor, false);
  const sent = f.mail.sent.at(-1);
  assert.match(sent.code, /^\d{6}$/);
  assert.equal(sent.to, dummy.email);
  assert.equal((await f.c.post('/api/email/confirm', { code: wrongCode(sent.code) })).status, 401);
  assert.equal((await f.c.post('/api/email/confirm', { code: sent.code })).status, 200);
  assert.equal((await other.get('/api/me')).status, 401);
  assert.equal((await f.c.get('/api/me')).json.twoFactor, true);
  await f.c.post('/api/logout');
  assert.equal((await f.c.post('/api/login', credentials)).status, 202);
  assert.equal(f.c.cookies.has('kh_auth'), false);
  assert.equal(f.c.cookies.has('kh_step'), true);
  assert.equal((await f.c.get('/api/me')).status, 401);
  assert.equal((await f.c.get('/dashboard')).status, 303);
  assert.ok((await f.c.get('/api/config')).json.pending);
  const code = f.mail.sent.at(-1).code;
  const row = await f.db.collection('emailChallenges').findOne({ purpose: 'login' });
  assert.equal(row.code, undefined);
  assert.match(row.codeHash, /^[a-f0-9]{64}$/);
  assert.notEqual(row.codeHash, code);
  assert.equal((await verify(f, code)).status, 200);
  assert.equal((await f.c.get('/api/me')).status, 200);
  assert.equal((await verify(f, code)).status, 401);
  assert.equal(
    (await f.db.collection('emailChallenges').findOne({ purpose: 'login' })).codeHash,
    undefined
  );
});
test('resend cooldown; old code cancelled and new code verifies', async (t) => {
  const f = await enabled(t);
  await f.c.post('/api/login', credentials);
  const old = f.mail.sent.at(-1).code;
  const limited = await f.c.post('/api/email/login/resend');
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('Retry-After')) > 0);
  f.advance(61);
  assert.equal((await f.c.post('/api/email/login/resend')).status, 200);
  const fresh = f.mail.sent.at(-1).code;
  // An independently random six-digit code can repeat with probability 1/1,000,000.
  if (fresh !== old) assert.equal((await verify(f, old)).status, 401);
  assert.equal((await verify(f, fresh)).status, 200);
});
test('code expires at five minutes, independent of background TTL cleanup', async (t) => {
  const f = await enabled(t);
  await f.c.post('/api/login', credentials);
  const code = f.mail.sent.at(-1).code;
  f.advance(301);
  assert.equal((await verify(f, code)).status, 401);
  assert.equal((await f.c.get('/api/me')).status, 401);
});
test('five wrong codes exhaust budget and lock OTP; resend does not bypass it', async (t) => {
  const f = await enabled(t);
  await f.c.post('/api/login', credentials);
  const code = f.mail.sent.at(-1).code;
  for (let i = 0; i < 5; i++)
    assert.equal((await verify(f, wrongCode(code))).status, i === 4 ? 429 : 401);
  assert.equal((await verify(f, code)).status, 429);
  f.advance(61);
  assert.equal((await f.c.post('/api/email/login/resend')).status, 429);
  assert.equal((await f.c.get('/api/me')).status, 401);
});
test('concurrent correct-code requests create exactly one authenticated session', async (t) => {
  const f = await enabled(t);
  await f.c.post('/api/login', credentials);
  const raw = f.c.cookies.get('kh_step');
  const clients = [browserClient(f.origin), browserClient(f.origin)];
  clients.forEach((c) => c.cookies.set('kh_step', raw));
  const results = await Promise.all(
    clients.map((c) => c.post('/api/email/login/verify', { code: f.mail.sent.at(-1).code }))
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 401]);
  assert.equal(await f.db.collection('sessions').countDocuments(), 1);
});
test('mail failure gives a clear error, cannot enable 2FA or authenticate, leaves no valid code', async (t) => {
  const f = await registered(t);
  await f.c.post('/api/login', credentials);
  f.mail.fail = true;
  const enrollment = await f.c.post('/api/email/enable');
  assert.equal(enrollment.status, 503);
  assert.match(enrollment.json.message, /Email could not be sent/);
  assert.equal((await f.c.get('/api/me')).json.twoFactor, false);
  f.mail.fail = false;
  f.advance(61);
  await f.c.post('/api/email/enable');
  await f.c.post('/api/email/confirm', { code: f.mail.sent.at(-1).code });
  await f.c.post('/api/logout');
  f.mail.fail = true;
  assert.equal((await f.c.post('/api/login', credentials)).status, 503);
  assert.equal(f.c.cookies.has('kh_auth'), false);
  assert.equal((await f.c.get('/api/me')).status, 401);
  const row = await f.db.collection('emailChallenges').findOne({ purpose: 'login' });
  assert.equal(row.status, 'failed');
  assert.equal(row.codeHash, undefined);
});

test('OTP failure counter survives resending a replacement code', async (t) => {
  const f = await enabled(t);
  await f.c.post('/api/login', credentials);
  for (let i = 0; i < 3; i++)
    assert.equal((await verify(f, wrongCode(f.mail.sent.at(-1).code))).status, 401);
  f.advance(61);
  assert.equal((await f.c.post('/api/email/login/resend')).status, 200);
  const fresh = f.mail.sent.at(-1).code;
  assert.equal((await verify(f, wrongCode(fresh))).status, 401);
  assert.equal((await verify(f, wrongCode(fresh))).status, 429);
  assert.equal((await verify(f, fresh)).status, 429);
});
