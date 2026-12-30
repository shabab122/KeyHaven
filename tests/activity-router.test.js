import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { activityRoutes } from '../server/routes/activity.js';
import { protectWrites, handleError, HttpError } from '../server/http.js';
import { auditEntry, RETENTION_DAYS } from '../server/auth/audit.js';

const time = Date.UTC(2026, 11, 30);
const own = 'account-a';
function equal(a, b) {
  return a instanceof Date && b instanceof Date ? +a === +b : a === b;
}
function matches(row, query) {
  return Object.entries(query).every(([key, predicate]) => {
    if (key === '$or') return predicate.some((part) => matches(row, part));
    const actual = row[key];
    if (predicate && typeof predicate === 'object' && !(predicate instanceof Date))
      return Object.entries(predicate).every(([operator, value]) =>
        operator === '$gt'
          ? actual > value
          : operator === '$gte'
            ? actual >= value
            : operator === '$lt'
              ? actual < value
              : operator === '$in'
                ? value.includes(actual)
                : false
      );
    return equal(actual, predicate);
  });
}
function fakeCollection(rows) {
  return {
    find(query) {
      let found = rows.filter((row) => matches(row, query));
      return {
        sort() {
          found.sort((a, b) => +b.at - +a.at || (a._id < b._id ? 1 : a._id > b._id ? -1 : 0));
          return this;
        },
        limit(n) {
          found = found.slice(0, n);
          return this;
        },
        async toArray() {
          return found;
        },
      };
    },
    async countDocuments(query) {
      return rows.filter((row) => matches(row, query)).length;
    },
    async updateOne(query, pipeline) {
      const found = rows.find((row) => matches(row, query));
      if (found) found.readAt ??= pipeline[0].$set.readAt.$ifNull[1];
      return { matchedCount: found ? 1 : 0 };
    },
    async updateMany(query, update) {
      const found = rows.filter((row) => matches(row, query));
      for (const row of found) row.readAt = update.$set.readAt;
      return { modifiedCount: found.length };
    },
  };
}

test('HTTP Activity router enforces owner, origin, pagination, expiry, filters and acknowledgement against test double', async (t) => {
  const ownAlert = auditEntry('password.changed', own, time, 'Chrome · Linux');
  const foreign = auditEntry('password.reset', 'account-b', time, 'Browser');
  const expired = auditEntry(
    'password.changed',
    own,
    time - (RETENTION_DAYS + 1) * 86400000,
    'Browser'
  );
  const rows = [
    ownAlert,
    foreign,
    expired,
    ...Array.from({ length: 30 }, () => auditEntry('profile.updated', own, time, 'Browser')),
  ];
  const app = express();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      })
  );
  const origin = 'http://127.0.0.1:' + server.address().port;
  const auth = {
    required(req, res, next) {
      // Test-only identity stub; real app obtains identity from credential middleware.
      if (req.get('x-test-user') !== own) throw new HttpError(401, 'Sign in');
      req.auth = { user: { _id: own } };
      next();
    },
  };
  app.use(
    '/api',
    protectWrites(origin),
    express.json(),
    activityRoutes({
      store: { auditEvents: fakeCollection(rows) },
      auth,
      now: () => time,
      limits: { byIp: () => (req, res, next) => next() },
    })
  );
  app.use(handleError);
  async function get(path, withAuth = true) {
    const response = await fetch(origin + '/api/activity' + path, {
      headers: withAuth ? { 'x-test-user': own } : {},
    });
    return { status: response.status, data: await response.json() };
  }
  async function post(path, data, requestOrigin = origin) {
    const response = await fetch(origin + '/api/activity/' + path, {
      method: 'POST',
      headers: {
        'x-test-user': own,
        origin: requestOrigin,
        'content-type': 'application/json',
        'x-keyhaven-request': '1',
      },
      body: JSON.stringify(data),
    });
    return { status: response.status, data: await response.json() };
  }
  assert.equal((await get('', false)).status, 401);
  assert.equal((await get('?filter=bad')).status, 400);
  assert.equal((await get('?before=abc')).status, 400);
  const first = (await get('')).data;
  assert.equal(first.events.length, 25);
  const second = (await get('?before=' + first.next)).data;
  assert.equal(second.events.length, 6);
  assert.equal(second.next, null);
  assert.equal(new Set([...first.events, ...second.events].map((e) => e.id)).size, 31);
  const alerts = (await get('?filter=alerts')).data;
  assert.equal(alerts.events.length, 1);
  assert.equal(alerts.events[0].id, ownAlert._id);
  assert.equal(alerts.unread, 1);
  assert.equal((await post('read', { id: foreign._id })).status, 404);
  assert.equal((await post('read', { id: expired._id })).status, 404);
  assert.equal((await post('read', { id: ownAlert._id }, 'https://other.test')).status, 403);
  assert.equal((await post('read', { id: ownAlert._id })).status, 200);
  assert.equal((await get('')).data.unread, 0);
  assert.equal((await post('read-all', {})).data.marked, 0);
});
