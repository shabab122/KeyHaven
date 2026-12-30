import { randomUUID } from 'node:crypto';
import { HttpError } from '../http.js';
import { mayDelete } from './data.js';

export const PURGE_DELAY_MS = 60000;
const LEASE_MS = 120000;
const ordinaryRoles = { $in: [null, 'user'] };
const deleted = 'deleted-account';

// Persist the job and revoke every current session in one authoritative account update.
export async function requestDeletion(store, user, now) {
  if (!mayDelete(user))
    throw new HttpError(
      403,
      'Only ordinary accounts may request self-deletion. Staff must first have their role removed by an authorized operator.'
    );
  const result = await store.users.updateOne(
    {
      _id: user._id,
      version: user.version,
      role: ordinaryRoles,
      disabledAt: null,
      deletionRequestedAt: { $exists: false },
    },
    {
      $set: {
        disabledAt: new Date(now),
        deletionRequestedAt: new Date(now),
        deletionPurgeAfter: new Date(now + PURGE_DELAY_MS),
      },
      $inc: { version: 1 },
    }
  );
  if (!result.matchedCount) throw new HttpError(409, 'Account changed. Sign in again and retry.');
}

// Lease allows interrupted jobs to be retried. Delete account last: failed cleanup leaves a
// disabled, non-restorable account and a durable pending job. Repeated operations are idempotent.
export async function sweepDeletions(
  store,
  now = Date.now,
  report = () => console.error('Account deletion cleanup will retry.')
) {
  let completed = 0;
  for (let count = 0; count < 20; count++) {
    const time = now(),
      lease = randomUUID();
    const user = await store.users.findOneAndUpdate(
      {
        role: ordinaryRoles,
        disabledAt: { $ne: null },
        deletionRequestedAt: { $type: 'date' },
        deletionPurgeAfter: { $lte: new Date(time) },
        $or: [
          { deletionLeaseUntil: { $exists: false } },
          { deletionLeaseUntil: { $lte: new Date(time) } },
        ],
      },
      { $set: { deletionLease: lease, deletionLeaseUntil: new Date(time + LEASE_MS) } },
      {
        sort: { deletionPurgeAfter: 1 },
        returnDocument: 'after',
        projection: { _id: 1, email: 1, deletionRequestedAt: 1, version: 1 },
      }
    );
    if (!user) break;
    const userId = user._id;
    try {
      // Existing email links for this account are removed. Restrict unbound registration
      // links to those issued before deletion so a future registration is not removed.
      await store.sessions.deleteMany({ userId });
      await store.challenges.deleteMany({ userId });
      await store.securityChallenges.deleteMany({ userId });
      await store.accountLinks.deleteMany({ userId });
      await store.accountLinks.deleteMany({
        userId: null,
        purpose: 'register',
        email: user.email,
        expiresAt: { $lte: new Date(user.deletionRequestedAt.getTime() + 15 * 60000) },
      });
      await store.auditEvents.deleteMany({ userId });
      await store.adminEvents.updateMany({ actorId: userId }, { $set: { actorId: deleted } });
      await store.adminEvents.updateMany({ targetId: userId }, { $set: { targetId: deleted } });
      await store.users.updateMany(
        { 'lastAdministrativeChange.actorId': userId },
        { $set: { 'lastAdministrativeChange.actorId': deleted } }
      );
      const result = await store.users.deleteOne({
        _id: userId,
        version: user.version,
        deletionLease: lease,
        role: ordinaryRoles,
      });
      completed += result.deletedCount;
    } catch {
      report();
    }
  }
  return completed;
}

export function createDeletionWorker({ store, now }) {
  let timer, running;
  function tick() {
    if (!running)
      running = sweepDeletions(store, now)
        .catch(() => console.error('Account deletion worker unavailable; will retry.'))
        .finally(() => {
          running = undefined;
        });
    return running;
  }
  return {
    start() {
      if (timer) return;
      timer = setInterval(tick, 30000);
      timer.unref();
      tick();
    },
    async stop() {
      clearInterval(timer);
      timer = undefined;
      await running;
    },
  };
}
