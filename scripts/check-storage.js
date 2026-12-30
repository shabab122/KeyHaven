import bcrypt from 'bcrypt';
import { MongoClient } from 'mongodb';
import { readConfig } from '../server/config.js';
const email = process.argv[2]?.trim().toLowerCase();
const config = readConfig();
if (
  !/^[^@\s]+@[^@\s]+\.test$/.test(email ?? '') ||
  !/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(config.uri)
) {
  console.error(
    'Use a dummy .test email and a local MongoDB URI. Example: npm run proof -- demo@example.test'
  );
  process.exit(1);
}
const client = new MongoClient(config.uri, { serverSelectionTimeoutMS: 4500 });
try {
  const user = await client
    .db()
    .collection('users')
    .findOne({ email }, { projection: { password: 1, passwordHash: 1 } });
  if (!user) throw new Error('No such demo account');
  const hash = user.passwordHash;
  const result = {
    plaintextFieldPresent: Object.hasOwn(user, 'password'),
    bcryptFormat: /^\$2[ab]\$\d{2}\$[./0-9A-Za-z]{53}$/.test(hash),
    cost: bcrypt.getRounds(hash),
  };
  console.table(result);
  if (result.plaintextFieldPresent || !result.bcryptFormat || result.cost !== 12)
    process.exitCode = 1;
} catch {
  console.error('Check the local MongoDB service and register the dummy account first.');
  process.exitCode = 1;
} finally {
  await client.close();
}
