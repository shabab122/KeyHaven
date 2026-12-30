import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registered, browserClient, credentials, dummy, waitLink } from './fixture.js';
import { auditEntry, RETENTION_DAYS } from '../server/auth/audit.js';

test('activity API logs known account failures, real sign-ins, alerts and account changes; isolates owners', async (t) => {
  const f = await registered(t);
  const chrome = { 'User-Agent': 'Chrome/99 Linux private-header' };
  const firefox = { 'User-Agent': 'Firefox/99 Linux' };
  assert.equal((await f.c.get('/api/activity')).status, 401);
  assert.equal((await f.c.post('/api/login', credentials, chrome)).status, 200);
  const stranger = browserClient(f.origin);
  for (let n = 0; n < 3; n++)
    assert.equal(
      (await stranger.post('/api/login', { ...credentials, password: 'wrong-password' }, firefox))
        .status,
      401
    );
  const second = browserClient(f.origin);
  assert.equal((await second.post('/api/login', credentials, firefox)).status, 200);
  assert.equal((await f.c.post('/api/account/profile', { name: 'New Name' })).status, 200);
  let result = await f.c.get('/api/activity');
  assert.equal(result.status, 200);
  assert.equal(result.json.failed24h, 3);
  assert.equal(result.json.signins24h, 2);
  assert.equal(result.json.unread, 2);
  assert.equal((await f.c.get('/api/me')).json.unreadAlerts, 2);
  assert.ok(result.json.events.some((e) => e.type === 'profile.updated'));
  assert.ok(!JSON.stringify(result.json).includes('private-header'));
  assert.ok(!JSON.stringify(result.json).includes(dummy.password));
  assert.ok(result.json.events.every((e) => e.userId === undefined));
  const { events } = (await f.c.get('/api/activity?filter=alerts')).json;
  assert.equal(events.length, 2);
  const alert = events[0];
  assert.equal(
    (await f.c.post('/api/activity/read', { id: alert.id }, { origin: 'https://wrong.test' }))
      .status,
    403
  );
  const otherEmail = 'other@example.test';
  await stranger.post('/api/register', { email: otherEmail });
  const { token } = await waitLink(f.mail, 'register', 1);
  assert.equal(
    (
      await stranger.post('/api/register/complete', {
        token,
        name: 'Other User',
        password: dummy.password,
      })
    ).status,
    201
  );
  assert.equal(
    (await stranger.post('/api/login', { email: otherEmail, password: dummy.password })).status,
    200
  );
  assert.equal((await stranger.post('/api/activity/read', { id: alert.id })).status, 404);
  assert.equal((await stranger.get('/api/activity')).json.unread, 0);
  assert.equal((await f.c.post('/api/activity/read', { id: alert.id })).status, 200);
  assert.equal((await f.c.post('/api/activity/read', { id: alert.id })).status, 200);
  assert.equal((await f.c.get('/api/activity')).json.unread, 1);
  assert.equal((await f.c.post('/api/activity/read-all', {})).json.marked, 1);
  assert.equal((await f.c.get('/api/activity')).json.unread, 0);
  assert.equal((await f.c.get('/api/me')).json.unreadAlerts, 0);
  assert.equal((await f.c.get('/api/activity?filter=unknown')).status, 400);
  assert.equal((await f.c.get('/api/activity?before=bad')).status, 400);
});

test('activity pagination handles identical timestamps, explicit expiry and foreign cursor', async (t) => {
  const f = await registered(t);
  await f.c.post('/api/login', credentials);
  const user = await f.db.collection('users').findOne({ email: dummy.email });
  const entries = f.db.collection('auditEvents');
  const time = f.now();
  await entries.insertMany(
    Array.from({ length: 30 }, () => auditEntry('profile.updated', user._id, time, 'Browser'))
  );
  await entries.insertOne(
    auditEntry('password.changed', user._id, time - (RETENTION_DAYS + 1) * 86400000, 'Browser')
  );
  await entries.insertOne(auditEntry('password.changed', 'foreign-user', time, 'Browser'));
  const first = (await f.c.get('/api/activity')).json;
  assert.equal(first.events.length, 25);
  assert.ok(first.next);
  const next = (await f.c.get('/api/activity?before=' + encodeURIComponent(first.next))).json;
  assert.equal(next.events.length, 7);
  assert.equal(new Set([...first.events, ...next.events].map((e) => e.id)).size, 32);
  assert.equal(first.unread, 0);
  assert.equal(next.next, null);
});
