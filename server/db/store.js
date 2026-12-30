export async function initStore(db) {
  const adminEvents = db.collection('adminEvents');
  const auditEvents = db.collection('auditEvents');
  const users = db.collection('users');
  const sessions = db.collection('sessions');
  const challenges = db.collection('emailChallenges');
  const limits = db.collection('limits');
  const securityChallenges = db.collection('securityChallenges');
  const accountLinks = db.collection('accountLinks');
  await Promise.all([
    adminEvents.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    adminEvents.createIndex({ at: -1, _id: -1 }),
    users.createIndex({ role: 1, email: 1 }),
    users.createIndex({ deletionPurgeAfter: 1 }, { sparse: true }),
    challenges.createIndex({ userId: 1 }),
    securityChallenges.createIndex({ userId: 1 }),
    accountLinks.createIndex({ userId: 1 }),
    users.createIndex({ disabledAt: 1, email: 1 }),
    auditEvents.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    auditEvents.createIndex({ userId: 1, at: -1, _id: -1 }),
    auditEvents.createIndex({ userId: 1, type: 1, at: -1 }),
    auditEvents.createIndex({ userId: 1, severity: 1, readAt: 1 }),
    users.createIndex({ email: 1 }, { unique: true }),
    sessions.createIndex({ userId: 1 }),
    users.createIndex(
      { 'passkeys.id': 1 },
      { unique: true, partialFilterExpression: { 'passkeys.id': { $exists: true } } }
    ),
    challenges.createIndex({ tokenHash: 1 }),
    accountLinks.createIndex({ tokenHash: 1 }, { unique: true, sparse: true }),
    ...[sessions, challenges, limits, accountLinks, securityChallenges].map((c) =>
      c.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    ),
  ]);
  return {
    users,
    sessions,
    challenges,
    limits,
    accountLinks,
    securityChallenges,
    auditEvents,
    adminEvents,
  };
}

export function event(label, time) {
  return { events: { $each: [{ label, at: new Date(time) }], $position: 0, $slice: 6 } };
}
