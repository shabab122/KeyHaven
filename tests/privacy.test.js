import test from 'node:test';
import assert from 'node:assert/strict';
import {
  personalData,
  privacyPreferences,
  requireFreshPrivacy,
  mayDelete,
} from '../server/privacy/data.js';
import { requestDeletion, sweepDeletions, PURGE_DELAY_MS } from '../server/privacy/deletion.js';
import { isManageable, isSuspended } from '../server/auth/rbac.js';
import { directoryView } from '../server/routes/admin.js';

const now = Date.UTC(2026, 11, 31);
const user = {
  _id: 'private-user-id',
  role: 'user',
  version: 2,
  email: 'owner@example.test',
  name: 'Owner',
  passwordHash: 'private-password-hash',
  recoveryKeyHash: 'private-recovery-key',
  recoveryCodeHashes: ['private-backup-code'],
  totp: { encrypted: 'private-totp' },
  passkeys: [{ label: 'Laptop', id: 'private-passkey-id', publicKey: 'private-public-key' }],
  events: [{ label: 'Signed in', at: new Date(now), token: 'private-event-token' }],
};

test('personal export is allowlisted, bounded and excludes credentials and internal IDs', () => {
  const session = {
    _id: 'private-session',
    userId: user._id,
    iat: now / 1000,
    method: 'totp',
    device: 'Browser',
  };
  const activity = {
    _id: 'private-audit',
    userId: user._id,
    label: 'Signed in',
    secret: 'private-something',
  };
  const exportData = personalData(user, Array(501).fill(session), Array(5001).fill(activity), now);
  assert.equal(exportData.profile.email, user.email);
  assert.equal(exportData.security.backupCodesRemaining, 1);
  assert.equal(exportData.security.passkeys[0].label, 'Laptop');
  assert.equal(exportData.activeSessions.length, 500);
  assert.equal(exportData.securityActivity.length, 5000);
  assert.equal(exportData.scope.sessionsTruncated, true);
  assert.equal(exportData.scope.activityTruncated, true);
  assert.doesNotMatch(JSON.stringify(exportData), /private-/);
  assert.deepEqual(privacyPreferences({}), { maskEmail: false });
  assert.deepEqual(privacyPreferences({ privacy: { maskEmail: 'true' } }), { maskEmail: false });
  assert.deepEqual(privacyPreferences({ privacy: { maskEmail: true } }), { maskEmail: true });
});

test('fresh privacy verification enforces current method, age and backup-code restriction', () => {
  const check = (u, method, age) =>
    requireFreshPrivacy({ user: u, proof: { method, iat: now / 1000 - age } }, now);
  assert.doesNotThrow(() => check(user, 'totp', 300));
  assert.doesNotThrow(() => check(user, 'passkey', 0));
  for (const method of ['recovery-code', 'email-otp', 'password'])
    assert.throws(() => check(user, method, 0), { status: 403 });
  for (const age of [301, -2, NaN]) assert.throws(() => check(user, 'totp', age), { status: 403 });
  assert.doesNotThrow(() => check({ emailTwoFactor: true }, 'email-otp', 0));
  assert.throws(() => check({ emailTwoFactor: true }, 'password', 0), { status: 403 });
  assert.doesNotThrow(() => check({}, 'password', 0));
  assert.throws(() => requireFreshPrivacy(null, now), { status: 401 });
});

test('deletion atomically disables identity and revokes version; staff and pending accounts are protected', async () => {
  const writes = [];
  const store = {
    users: {
      updateOne: async (...args) => {
        writes.push(args);
        return { matchedCount: 1 };
      },
    },
  };
  for (const role of ['admin', 'auditor', 'unknown']) {
    assert.equal(mayDelete({ ...user, role }), false);
    await assert.rejects(requestDeletion(store, { ...user, role }, now), { status: 403 });
  }
  await requestDeletion(store, user, now);
  assert.equal(writes.length, 1);
  const [filter, update] = writes[0];
  assert.equal(filter._id, user._id);
  assert.equal(filter.version, 2);
  assert.deepEqual(filter.role, { $in: [null, 'user'] });
  assert.equal(update.$inc.version, 1);
  assert.equal(update.$set.deletionPurgeAfter.getTime(), now + PURGE_DELAY_MS);
  const pending = { ...user, ...update.$set };
  assert.equal(isSuspended(pending), true);
  assert.equal(mayDelete(pending), false);
  assert.equal(isManageable({ _id: 'admin' }, pending), false);
  assert.equal(directoryView(pending).manageable, false);
  assert.equal(directoryView(pending).deletionPending, true);
  await assert.rejects(
    requestDeletion({ users: { updateOne: async () => ({ matchedCount: 0 }) } }, user, now),
    { status: 409 }
  );
});

test('cleanup scopes data to deleted owner, redacts admin references, retries failures, removes account last', async () => {
  const calls = [];
  let claimed = false,
    fail = true;
  const pending = { ...user, deletionRequestedAt: new Date(now - PURGE_DELAY_MS) };
  const scoped = (name) => ({
    deleteMany: async (filter) => {
      calls.push([name, filter]);
      if (name === 'securityChallenges' && fail) throw Error('unavailable');
    },
  });
  const store = {
    users: {
      findOneAndUpdate: async (filter, update) => {
        assert.deepEqual(filter.role, { $in: [null, 'user'] });
        assert.ok(filter.deletionPurgeAfter.$lte instanceof Date);
        assert.ok(update.$set.deletionLeaseUntil instanceof Date);
        if (claimed) return null;
        claimed = true;
        return pending;
      },
      updateMany: async (filter, update) => calls.push(['user-redaction', filter, update]),
      deleteOne: async (filter) => {
        calls.push(['user-final', filter]);
        return { deletedCount: 1 };
      },
    },
    sessions: scoped('sessions'),
    challenges: scoped('challenges'),
    securityChallenges: scoped('securityChallenges'),
    accountLinks: scoped('accountLinks'),
    auditEvents: scoped('auditEvents'),
    adminEvents: {
      updateMany: async (filter, update) => calls.push(['admin-redaction', filter, update]),
    },
  };
  let failures = 0;
  assert.equal(
    await sweepDeletions(
      store,
      () => now,
      () => failures++
    ),
    0
  );
  assert.equal(failures, 1);
  assert.equal(
    calls.some(([name]) => name === 'user-final'),
    false
  );
  fail = false;
  claimed = false;
  calls.length = 0;
  assert.equal(await sweepDeletions(store, () => now + 120000), 1);
  assert.equal(calls.at(-1)[0], 'user-final');
  assert.equal(calls.at(-1)[1]._id, user._id);
  assert.ok(calls.at(-1)[1].deletionLease);
  for (const name of ['sessions', 'challenges', 'securityChallenges', 'auditEvents'])
    assert.deepEqual(calls.find(([n]) => n === name)[1], { userId: user._id });
  assert.equal(calls.filter(([name]) => name === 'admin-redaction').length, 2);
  assert.equal(
    calls.find(([name, filter]) => name === 'accountLinks' && filter.purpose === 'register')[1]
      .email,
    user.email
  );
});
