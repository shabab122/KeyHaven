import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeAudit, auditEntry, auditView, RETENTION_DAYS } from '../server/auth/audit.js';
import { randomBytes } from 'node:crypto';

function matches(row, query) {
  return Object.entries(query).every(([key, value]) => {
    const actual = row[key];
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      return Object.entries(value).every(([op, expected]) =>
        op === '$in'
          ? expected.includes(actual)
          : op === '$gt'
            ? actual > expected
            : op === '$gte'
              ? actual >= expected
              : op === '$lte'
                ? actual <= expected
                : false
      );
    }
    return actual === value;
  });
}
function harness() {
  let time = Date.UTC(2026, 11, 30);
  const rows = [];
  const auditEvents = {
    async insertOne(row) {
      rows.push(row);
    },
    async findOne(query) {
      return rows.find((row) => matches(row, query)) ?? null;
    },
    async countDocuments(query, { limit } = {}) {
      return Math.min(rows.filter((row) => matches(row, query)).length, limit ?? Infinity);
    },
    async updateOne(query, update) {
      if (!rows.some((row) => matches(row, query))) rows.push(update.$setOnInsert);
    },
  };
  const audit = makeAudit({
    store: { auditEvents },
    config: { lookupKey: randomBytes(32) },
    now: () => time,
  });
  return {
    audit,
    rows,
    advance: (ms) => {
      time += ms;
    },
  };
}
const ua = (value) => ({ get: () => value });
const chrome = ua('Mozilla Chrome/99 Linux SECRET-cookie-token');
const firefox = ua('Mozilla Firefox/99 Linux secret-data');

test('audit records use fixed metadata and redacted public projections', () => {
  const stamp = Date.now();
  const row = auditEntry('password.changed', 'owner', stamp, 'Chrome · Linux', 'not-a-method');
  assert.equal(row.expiresAt.getTime() - stamp, RETENTION_DAYS * 86400000);
  assert.equal(row.severity, 'high');
  assert.equal(row.readAt, null);
  assert.equal(row.method, undefined);
  assert.equal(auditView(row).unread, true);
  assert.equal(auditView({ ...row, readAt: new Date() }).unread, false);
  assert.equal(auditView(row).userId, undefined);
  assert.equal(auditView(row).expiresAt, undefined);
  assert.throws(() => auditEntry('__proto__', 'owner', stamp, 'Browser'));
});

test('first successful sign-in establishes baseline; new coarse device and backup code alert', async () => {
  const { audit, rows } = harness();
  await audit.signedIn('a', chrome, 'password');
  await audit.signedIn('a', chrome, 'password');
  await audit.signedIn('b', firefox, 'password');
  await audit.signedIn('a', firefox, 'passkey');
  await audit.signedIn('a', firefox, 'passkey');
  await audit.signedIn('a', chrome, 'recovery-code');
  assert.deepEqual(
    rows.map((row) => row.type),
    [
      'login.success',
      'login.success',
      'login.success',
      'login.new-device',
      'login.success',
      'login.backup',
    ]
  );
  assert.equal(rows[3].device, 'Firefox · Linux');
  assert.equal(rows[5].severity, 'high');
  assert.ok(!JSON.stringify(rows).includes('SECRET-cookie-token'));
  assert.ok(!JSON.stringify(rows).includes('secret-data'));
});

test('three failures in ten minutes trigger deduplicated alert for that account', async () => {
  const { audit, rows, advance } = harness();
  await audit.failure('login.failed', undefined, chrome, 'password');
  await audit.failure('login.failed', 'a', chrome, 'password');
  await audit.failure('login.failed', 'b', chrome, 'password');
  await audit.failure('factor.failed', 'a', chrome, 'totp');
  assert.equal(rows.filter((row) => row.type === 'login.repeated-failures').length, 0);
  await audit.failure('login.failed', 'a', chrome, 'password');
  await audit.failure('login.failed', 'a', chrome, 'password');
  assert.equal(rows.filter((row) => row.type === 'login.repeated-failures').length, 1);
  assert.equal(rows.find((row) => row.type === 'login.repeated-failures').userId, 'a');
  advance(600001);
  await audit.failure('login.failed', 'a', chrome, 'password');
  assert.equal(rows.filter((row) => row.type === 'login.repeated-failures').length, 1);
});
test('expired history does not classify a new sign-in as unfamiliar', async () => {
  const { audit, rows, advance } = harness();
  await audit.signedIn('a', chrome, 'password');
  advance(RETENTION_DAYS * 86400000 + 1);
  await audit.signedIn('a', firefox, 'password');
  assert.equal(rows.at(-1).type, 'login.success');
});
test('audit write outage does not change authentication result or log secrets', async () => {
  const original = console.error,
    diagnostics = [];
  console.error = (...args) => diagnostics.push(args);
  try {
    const audit = makeAudit({
      store: {
        auditEvents: {
          async insertOne() {
            throw new Error('secret-value');
          },
        },
      },
      config: { lookupKey: randomBytes(32) },
      now: Date.now,
    });
    await audit.record('profile.updated', 'a', chrome);
    assert.deepEqual(diagnostics, [['Security audit write failed']]);
  } finally {
    console.error = original;
  }
});
