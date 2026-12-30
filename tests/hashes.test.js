import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { algorithms, hashPassword, verifyPassword, algorithmOf } from '../server/auth/hashes.js';
import { dummy } from './fixture.js';

for (const algorithm of algorithms) {
  test(algorithm + ': fresh salts, tagged hashes, correct/wrong password', async () => {
    const a = await hashPassword(dummy.password, algorithm);
    const b = await hashPassword(dummy.password, algorithm);
    assert.notEqual(a, b);
    assert.equal(algorithmOf(a), algorithm);
    assert.equal(await verifyPassword(dummy.password, a), true);
    assert.equal(await verifyPassword('incorrect test passphrase', a), false);
  });
}
test('original raw bcrypt format and older work factor remain verifiable', async () => {
  const legacy = await bcrypt.hash(dummy.password, 10);
  assert.equal(await verifyPassword(dummy.password, legacy), true);
  assert.equal(await verifyPassword(dummy.password, legacy.replace('$2b$', '$2a$')), true);
  assert.equal(await verifyPassword(dummy.password, 'malformed'), false);
  assert.equal(await verifyPassword(dummy.password, '$scrypt$N=999999999,r=8,p=1$bad$bad'), false);
});
