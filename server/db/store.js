export async function initStore(db) {
  const users = db.collection('users');
  const sessions = db.collection('sessions');
  const challenges = db.collection('emailChallenges');
  const limits = db.collection('limits');
  const securityChallenges = db.collection('securityChallenges');
  const accountLinks = db.collection('accountLinks');
  await Promise.all([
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
  return { users, sessions, challenges, limits, accountLinks, securityChallenges };
}

export function event(label, time) {
  return { events: { $each: [{ label, at: new Date(time) }], $position: 0, $slice: 6 } };
}
