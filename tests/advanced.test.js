import test from 'node:test';
import assert from 'node:assert/strict';
import { TOTP, Secret } from 'otpauth';
import {
  registered,
  enabled,
  browserClient,
  credentials,
  dummy,
  fixture,
  waitLink,
} from './fixture.js';
import { sealSecret, openSecret, acceptedStep } from '../server/auth/totp.js';

const totpCode = (secret, time) =>
  new TOTP({
    secret: Secret.fromBase32(secret),
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
  }).generate({ timestamp: time });
const password = { password: dummy.password };
async function setup(f) {
  const start = await f.c.post('/api/security/totp/start', password);
  assert.equal(start.status, 200, JSON.stringify(start.json));
  const { secret, setupToken, qr } = start.json;
  assert.ok(qr.startsWith('data:image/png;base64,'));
  const result = await f.c.post('/api/security/totp/confirm', {
    setupToken,
    code: totpCode(secret, f.now()),
  });
  assert.equal(result.status, 200, JSON.stringify(result.json));
  assert.equal(result.json.codes.length, 8);
  return { secret, codes: result.json.codes };
}
async function begin(f, c = f.c) {
  const r = await c.post('/api/login', credentials);
  assert.equal(r.status, 202, JSON.stringify(r.json));
  assert.equal(r.json.next, 'advanced');
  assert.equal((await c.get('/api/me')).status, 401);
  return r;
}

test('TOTP encryption is random, user-bound and rejects tampering', async () => {
  const config = { totpKey: Buffer.alloc(32, 2) };
  const secret = 'JBSWY3DPEHPK3PXP',
    a = sealSecret(config, 'u1', secret),
    b = sealSecret(config, 'u1', secret);
  assert.notEqual(a, b);
  assert.equal(openSecret(config, 'u1', a), secret);
  assert.throws(() => openSecret(config, 'u2', a));
  const [iv, tag, cipher] = a.split('.');
  const bytes = Buffer.from(cipher, 'base64url');
  bytes[0] ^= 1;
  assert.throws(() => openSecret(config, 'u1', [iv, tag, bytes.toString('base64url')].join('.')));
  const timestamp = 1700000000000,
    step = acceptedStep(secret, totpCode(secret, timestamp), timestamp);
  assert.equal(step, Math.floor(timestamp / 30000));
  assert.equal(acceptedStep(secret, totpCode(secret, timestamp), timestamp, step), null);
});

test('TOTP enrollment requires password/session, encrypts secret, invalidates prior sessions, and rejects replay', async (t) => {
  const f = await registered(t);
  assert.equal((await f.c.post('/api/security/totp/start', password)).status, 401);
  await f.c.post('/api/login', credentials);
  const other = browserClient(f.origin);
  await other.post('/api/login', credentials);
  assert.equal((await f.c.post('/api/security/totp/start', { password: 'wrong' })).status, 401);
  const start = await f.c.post('/api/security/totp/start', password);
  assert.equal(start.status, 200);
  const { secret, setupToken } = start.json;
  const code = totpCode(secret, f.now());
  assert.equal((await other.post('/api/security/totp/confirm', { setupToken, code })).status, 401);
  const confirmed = await f.c.post('/api/security/totp/confirm', { setupToken, code });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.json.codes.length, 8);
  assert.equal((await other.get('/api/me')).status, 401);
  const row = await f.db.collection('users').findOne({ email: dummy.email });
  assert.ok(row.totp.encrypted && !row.totp.encrypted.includes(secret));
  assert.equal(row.recoveryCodeHashes.length, 8);
  assert.equal(row.recoveryCodeHashes.includes(confirmed.json.codes[0]), false);
  assert.equal((await f.c.post('/api/security/totp/confirm', { setupToken, code })).status, 401);
  await begin(f);
  assert.equal((await f.c.post('/api/mfa/totp', { code })).status, 401);
  f.advance(31);
  assert.equal((await f.c.post('/api/mfa/totp', { code: totpCode(secret, f.now()) })).status, 200);
  assert.equal((await f.c.get('/api/me')).json.method, 'totp');
  assert.equal((await f.c.get('/api/me')).json.totp, undefined);
  await f.c.post('/api/logout');
  await begin(f);
  assert.equal((await f.c.post('/api/mfa/totp', { code: totpCode(secret, f.now()) })).status, 401);
});

test('strong-factor enrollment on legacy email-OTP account prevents old email fallback; expired challenge is rejected', async (t) => {
  const f = await enabled(t);
  f.advance(61);
  await f.c.post('/api/login', credentials);
  await f.c.post('/api/email/login/verify', { code: f.mail.sent.at(-1).code });
  const { secret, codes } = await setup(f);
  const n = f.mail.sent.filter((m) => m.purpose === 'login').length;
  const r = await begin(f);
  assert.deepEqual(r.json.methods, ['totp', 'recovery']);
  assert.equal(f.mail.sent.filter((m) => m.purpose === 'login').length, n);
  assert.equal((await f.c.post('/api/email/login/verify', { code: '000000' })).status, 401);
  f.advance(301);
  assert.equal((await f.c.post('/api/mfa/totp', { code: totpCode(secret, f.now()) })).status, 401);
  await begin(f);
  assert.equal((await f.c.post('/api/mfa/recovery', { code: codes[0] })).status, 200);
  assert.equal((await f.c.get('/api/me')).json.method, 'recovery-code');
  assert.equal((await f.c.get('/api/me')).json.recoveryCodesRemaining, 7);
  await f.c.post('/api/logout');
  await begin(f);
  assert.equal((await f.c.post('/api/mfa/recovery', { code: codes[0] })).status, 401);
});

test('a backup code is consumed atomically across concurrent sessions and rotation invalidates old codes', async (t) => {
  const f = await registered(t);
  await f.c.post('/api/login', credentials);
  const { codes } = await setup(f);
  const a = browserClient(f.origin),
    b = browserClient(f.origin);
  await begin(f, a);
  await begin(f, b);
  const results = await Promise.all([
    a.post('/api/mfa/recovery', { code: codes[0] }),
    b.post('/api/mfa/recovery', { code: codes[0] }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 401]);
  const winner = results[0].status === 200 ? a : b;
  const rotated = await winner.post('/api/security/recovery-codes/rotate', password);
  assert.equal(rotated.status, 200);
  assert.equal(rotated.json.codes.length, 8);
  await begin(f);
  assert.equal((await f.c.post('/api/mfa/recovery', { code: codes[1] })).status, 401);
  assert.equal((await f.c.post('/api/mfa/recovery', { code: rotated.json.codes[0] })).status, 200);
  assert.equal((await f.c.post('/api/security/totp/remove', password)).status, 409);
});

test('MFA password reset needs independent recovery proof, consumes backup code, preserves TOTP', async (t) => {
  const f = await registered(t);
  await f.c.post('/api/login', credentials);
  const { codes } = await setup(f);
  await f.c.post('/api/password/forgot', { email: dummy.email });
  const { token } = await waitLink(f.mail, 'reset');
  const newPassword = 'rainforest crystal spruce 528';
  assert.equal(
    (await f.c.post('/api/password/reset/inspect', { token })).json.recoveryKeyRequired,
    true
  );
  assert.equal(
    (await f.c.post('/api/password/reset', { token, password: newPassword })).status,
    403
  );
  assert.equal(
    (await f.c.post('/api/password/reset', { token, password: newPassword, recoveryKey: codes[0] }))
      .status,
    200
  );
  const login = await f.c.post('/api/login', { email: dummy.email, password: newPassword });
  assert.equal(login.json.next, 'advanced');
  assert.equal((await f.c.post('/api/mfa/recovery', { code: codes[0] })).status, 401);
  assert.equal((await f.c.post('/api/mfa/recovery', { code: codes[1] })).status, 200);
  assert.equal((await f.c.get('/api/me')).json.totpEnabled, true);
});

test('TOTP attempts bounded across new challenges; enrollment expires', async (t) => {
  const f = await registered(t);
  await f.c.post('/api/login', credentials);
  const start = await f.c.post('/api/security/totp/start', password);
  f.advance(301);
  assert.equal(
    (
      await f.c.post('/api/security/totp/confirm', {
        setupToken: start.json.setupToken,
        code: totpCode(start.json.secret, f.now()),
      })
    ).status,
    401
  );
  const { secret } = await setup(f);
  f.advance(31);
  await begin(f);
  // Use a code of arbitrary length rejected at schema separately, then wrong numeric codes.
  assert.equal((await f.c.post('/api/mfa/totp', { code: 'nope' })).status, 400);
  let wrong = '000000';
  const valid = new Set([-30, 0, 30].map((n) => totpCode(secret, f.now() + n * 1000)));
  while (valid.has(wrong)) wrong = String(Number(wrong) + 1).padStart(6, '0');
  for (let i = 0; i < 5; i++)
    assert.equal((await f.c.post('/api/mfa/totp', { code: wrong })).status, i === 4 ? 429 : 401);
  await begin(f);
  assert.equal((await f.c.post('/api/mfa/totp', { code: totpCode(secret, f.now()) })).status, 429);
});

test('passkey endpoints require localhost or HTTPS; localhost challenge is random, one-use and rejects malformed assertion', async (t) => {
  const f = await registered(t);
  assert.equal((await f.c.post('/api/passkey/login/start', {})).status, 409);
  const local = await fixture('argon2id', 'localhost');
  t.after(local.close);
  const c = browserClient(local.origin);
  const one = await c.post('/api/passkey/login/start', {});
  assert.equal(one.status, 200);
  const two = await c.post('/api/passkey/login/start', {});
  assert.equal(two.status, 200);
  assert.notEqual(one.json.options.challenge, two.json.options.challenge);
  assert.equal(two.json.options.userVerification, 'required');
  const invalid = { response: { id: 'fake', rawId: 'fake', type: 'public-key', response: {} } };
  assert.equal((await c.post('/api/passkey/login/verify', invalid)).status, 401);
  assert.equal((await c.post('/api/passkey/login/verify', invalid)).status, 401);
  assert.equal((await c.get('/api/me')).status, 401);
});

test('session list and device revocation are account scoped, idle and absolute expiry are enforced', async (t) => {
  const f = await registered(t);
  const other = browserClient(f.origin),
    third = browserClient(f.origin);
  await f.c.post('/api/login', credentials, { 'User-Agent': 'Mozilla Firefox/120 Linux' });
  await other.post('/api/login', credentials, { 'User-Agent': 'Chrome/123 Windows' });
  await third.post('/api/login', credentials);
  const list = await f.c.get('/api/sessions');
  assert.equal(list.status, 200);
  assert.equal(list.json.sessions.length, 3);
  const current = list.json.sessions.find((s) => s.current);
  assert.equal(current.device, 'Firefox · Linux');
  assert.equal(current.id.length, 64);
  assert.equal(current.id === f.c.cookies.get('kh_auth'), false);
  const remote = list.json.sessions.find((s) => s.device === 'Chrome · Windows');
  const unknown = await f.c.post('/api/sessions/revoke', { id: 'f'.repeat(64) });
  assert.equal(unknown.status, 404);
  assert.equal((await f.c.post('/api/sessions/revoke', { id: remote.id })).status, 200);
  assert.equal((await other.get('/api/me')).status, 401);
  assert.equal((await third.get('/api/me')).status, 200);
  await f.c.post('/api/sessions/revoke-others', {});
  assert.equal((await third.get('/api/me')).status, 401);
  assert.equal((await f.c.get('/api/me')).status, 200);
  f.advance(901);
  assert.equal((await f.c.get('/api/me')).status, 401);
  await f.c.post('/api/login', credentials);
  f.advance(800);
  assert.equal((await f.c.get('/api/me')).status, 200);
  f.advance(800);
  assert.equal((await f.c.get('/api/me')).status, 200);
  f.advance(201);
  assert.equal((await f.c.get('/api/me')).status, 401);
});
