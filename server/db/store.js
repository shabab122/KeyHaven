export async function initStore(db) {
  const users = db.collection('users');
  const sessions = db.collection('sessions');
  const limits = db.collection('limits');

  await Promise.all([
    users.createIndex({ email: 1 }, { unique: true }),
    sessions.createIndex({ userId: 1 }),
    ...[sessions, limits].map((c) =>
      c.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    ),
  ]);
  return { users, sessions, limits };
}

// Keep only a short, user-visible history and never put secrets in an event.
export function event(label, time) {
  return { events: { $each: [{ label, at: new Date(time) }], $position: 0, $slice: 6 } };
}
