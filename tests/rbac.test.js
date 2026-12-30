import test from 'node:test';
import assert from 'node:assert/strict';
import {
  roleOf,
  staffPermission,
  requireFreshStaff,
  isManageable,
  isSuspended,
} from '../server/auth/rbac.js';
import {
  adminEvent,
  adminEventView,
  changeAccount,
  setAdministrator,
} from '../server/auth/admin-actions.js';
import { directoryView } from '../server/routes/admin.js';

const clock = Date.UTC(2026, 11, 31);
const admin = {
  _id: 'admin',
  role: 'admin',
  version: 2,
  emailVerifiedAt: new Date(clock),
  totp: { encrypted: 'secret-material' },
};
const auditor = { ...admin, _id: 'audit', role: 'auditor' };
const user = {
  _id: 'user',
  version: 1,
  emailVerifiedAt: new Date(clock),
  passwordHash: 'never expose hash',
};
const identity = (u, method = 'totp', age = 0) => ({
  user: u,
  proof: { method, iat: clock / 1000 - age },
});

test('RBAC permission matrix denies ordinary, unknown, suspended, weak and backup-code identities', () => {
  assert.equal(roleOf({}), 'user');
  assert.equal(roleOf({ role: 'owner' }), 'user');
  assert.equal(staffPermission(identity(admin), 'manage'), true);
  assert.equal(staffPermission(identity(admin, 'passkey'), 'directory'), true);
  assert.equal(staffPermission(identity(auditor), 'overview'), true);
  assert.equal(staffPermission(identity(auditor), 'audit'), true);
  for (const permission of ['directory', 'manage'])
    assert.equal(staffPermission(identity(auditor), permission), false);
  for (const invalid of [
    null,
    identity(user),
    identity({ ...admin, role: 'root' }),
    identity({ ...admin, disabledAt: new Date(clock) }),
    identity({ ...admin, emailVerifiedAt: null }),
    identity({ ...admin, totp: null }),
    identity(admin, 'password'),
    identity(admin, 'email-otp'),
    identity(admin, 'recovery-code'),
  ])
    assert.equal(staffPermission(invalid, 'overview'), false);
  assert.equal(staffPermission(identity(admin), 'not-defined'), false);
  assert.equal(isManageable(admin, admin), false);
  assert.equal(isManageable(admin, { ...user, role: 'admin' }), false);
  assert.equal(isManageable(admin, { ...user, role: 'unknown' }), false);
  assert.equal(isManageable(admin, user), true);
  assert.doesNotThrow(() => requireFreshStaff(identity(admin, 'totp', 299), clock));
  assert.throws(() => requireFreshStaff(identity(admin, 'totp', 301), clock), { status: 403 });
  assert.throws(() => requireFreshStaff(identity(auditor), clock), { status: 403 });
});
function harness(users) {
  const rows = new Map(users.map((row) => [row._id, structuredClone(row)]));
  const central = [],
    userAudit = [],
    revoked = [];
  const ctx = {
    now: () => clock,
    store: {
      users: {
        async updateOne(filter, update) {
          const row = rows.get(filter._id);
          if (!row || row.version !== filter.version) return { matchedCount: 0 };
          const currentRole = row.role ?? null;
          if (
            typeof filter.role === 'string'
              ? filter.role !== currentRole
              : !filter.role.$in.includes(currentRole)
          )
            return { matchedCount: 0 };
          Object.assign(row, structuredClone(update.$set));
          row.version += update.$inc.version;
          return { matchedCount: 1 };
        },
      },
      sessions: {
        async deleteMany(filter) {
          revoked.push(filter);
          return { deletedCount: 1 };
        },
      },
      adminEvents: {
        async insertOne(row) {
          central.push(row);
          return { insertedId: row._id };
        },
      },
    },
    audit: {
      async record(...args) {
        userAudit.push(args);
      },
    },
  };
  const get = (id) => structuredClone(rows.get(id));
  return { ctx, rows, central, userAudit, revoked, get };
}

test('account actions enforce target/version, change roles, suspend/restore and invalidate sessions', async () => {
  const target = { ...user, totp: { encrypted: 'private' } };
  const f = harness([admin, target]);
  async function perform(action, role, expectedVersion = f.get('user').version) {
    return changeAccount(f.ctx, {
      actor: admin,
      target: f.get('user'),
      action,
      role,
      expectedVersion,
    });
  }
  await assert.rejects(perform('role.change', 'admin'), { status: 400 });
  await assert.rejects(perform('account.suspend', undefined, 2), { status: 409 });
  await assert.rejects(
    changeAccount(f.ctx, { actor: auditor, target, action: 'account.suspend', expectedVersion: 1 }),
    { status: 403 }
  );
  await assert.rejects(
    changeAccount(f.ctx, {
      actor: admin,
      target: admin,
      action: 'account.suspend',
      expectedVersion: 2,
    }),
    { status: 404 }
  );
  await perform('role.change', 'auditor');
  assert.equal(f.get('user').role, 'auditor');
  assert.equal(f.get('user').version, 2);
  await perform('account.suspend');
  assert.equal(isSuspended(f.get('user')), true);
  assert.equal(f.get('user').version, 3);
  assert.equal(staffPermission(identity(f.get('user')), 'overview'), false);
  await assert.rejects(perform('account.suspend'), { status: 409 });
  await perform('account.restore');
  assert.equal(isSuspended(f.get('user')), false);
  await perform('sessions.revoke');
  assert.equal(f.get('user').version, 5);
  assert.equal(f.central.length, 4);
  assert.equal(f.userAudit.length, 4);
  assert.deepEqual(
    f.revoked.map((x) => x.ver.$lte),
    [1, 2, 3, 4]
  );
  assert.equal(f.get('user').lastAdministrativeChange.action, 'sessions.revoke');
  assert.ok(!JSON.stringify(f.central).includes('private'));
  assert.ok(!JSON.stringify(f.central).includes('never expose hash'));
});
test('grant and revoke administrator only through trusted service, requiring verified strong MFA', async () => {
  const f = harness([user]);
  await assert.rejects(setAdministrator(f.ctx, user, 'grant'), { status: 409 });
  f.rows.get('user').totp = { encrypted: 'private' };
  await setAdministrator(f.ctx, f.get('user'), 'grant');
  assert.equal(f.get('user').role, 'admin');
  assert.equal(f.get('user').version, 2);
  assert.equal(f.central[0].actorId, 'local-operator');
  await assert.rejects(setAdministrator(f.ctx, f.get('user'), 'grant'), { status: 409 });
  await setAdministrator(f.ctx, f.get('user'), 'revoke');
  assert.equal(f.get('user').role, 'user');
  assert.equal(f.get('user').version, 3);
});
test('admin promotion to auditor requires enrolled MFA and independent verified email', async () => {
  const f = harness([admin, user]);
  await assert.rejects(
    changeAccount(f.ctx, {
      actor: admin,
      target: user,
      action: 'role.change',
      role: 'auditor',
      expectedVersion: 1,
    }),
    { status: 409 }
  );
  assert.equal(f.get('user').version, 1);
});
test('admin central log outage leaves latest event and version change committed', async () => {
  const f = harness([admin, user]);
  f.ctx.store.adminEvents.insertOne = async () => {
    throw new Error('private database details');
  };
  const log = console.error,
    messages = [];
  console.error = (...args) => messages.push(args);
  try {
    const response = await changeAccount(f.ctx, {
      actor: admin,
      target: user,
      action: 'account.suspend',
      expectedVersion: 1,
    });
    assert.equal(response.logStored, false);
    assert.equal(f.get('user').version, 2);
    assert.equal(f.get('user').lastAdministrativeChange.action, 'account.suspend');
    assert.equal(isSuspended(f.get('user')), true);
    assert.ok(!JSON.stringify(messages).includes('private database details'));
  } finally {
    console.error = log;
  }
});
test('directory and administrative event public views expose only allowed fields', () => {
  const id = adminEvent({
    action: 'account.suspend',
    actorId: 'admin',
    target: user,
    next: { ...user, disabledAt: new Date(clock) },
    now: clock,
  });
  assert.equal(adminEventView(id).expiresAt, undefined);
  assert.deepEqual(id.before, { role: 'user', status: 'active' });
  assert.deepEqual(id.after, { role: 'user', status: 'suspended' });
  const view = directoryView({
    ...user,
    name: 'Example',
    email: 'example@example.test',
    verified: true,
    strongMfa: false,
  });
  assert.equal(view.role, 'user');
  assert.equal(view.verified, true);
  assert.equal(view.passwordHash, undefined);
  assert.equal(view.totp, undefined);
  assert.equal(directoryView({ ...user, role: 'unexpected' }).manageable, false);
});
