import test from 'node:test';
import assert from 'node:assert/strict';
import { registered, credentials } from './fixture.js';
import { samplePassword } from '../server/routes/comparison.js';

test('comparison requires login, accepts only a fixed sample, measures and rate limits', async (t) => {
  const f = await registered(t);
  assert.equal((await f.c.post('/api/comparison')).status, 401);
  await f.c.post('/api/login', credentials);
  assert.equal((await f.c.post('/api/comparison', { password: 'not accepted' })).status, 400);
  const result = await f.c.post('/api/comparison');
  assert.equal(result.status, 200);
  assert.equal(result.json.samplePassword, samplePassword);
  assert.equal(result.json.rows.length, 3);
  for (const row of result.json.rows) {
    assert.ok(row.hashMs > 0);
    assert.ok(row.verifyMs > 0);
    assert.ok(row.output.startsWith('$'));
  }
  assert.equal((await f.c.post('/api/comparison')).status, 429);
  assert.equal(await f.db.collection('users').countDocuments(), 1);
  const collections = (await f.db.listCollections().toArray()).map((c) => c.name);
  assert.equal(collections.includes('comparisons'), false);
});
