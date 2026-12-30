// Run only on a trusted machine with access to the project's private .env and database.
// Does not accept passwords, create accounts or expose a network endpoint.
import { MongoClient } from 'mongodb';
import { z } from 'zod';
import { readConfig } from '../server/config.js';
import { initStore } from '../server/db/store.js';
import { makeAudit } from '../server/auth/audit.js';
import { setAdministrator } from '../server/auth/admin-actions.js';

const [operation, emailArg, confirmation, ...extra] = process.argv.slice(2);
const email = z.string().trim().max(254).toLowerCase().email().safeParse(emailArg);
if (
  !['grant', 'revoke'].includes(operation) ||
  !email.success ||
  extra.length ||
  (operation === 'grant' ? confirmation !== undefined : confirmation !== '--confirm')
) {
  console.error('Usage: npm run admin:role -- grant user@example.com');
  console.error('       npm run admin:role -- revoke user@example.com --confirm');
  console.error('Revoke invalidates existing sessions and can remove the last administrator.');
  process.exitCode = 1;
} else {
  let client;
  try {
    const config = readConfig();
    client = new MongoClient(config.uri, { serverSelectionTimeoutMS: 6500 });
    await client.connect();
    const db = client.db();
    if (['test', 'admin', 'config', 'local'].includes(db.databaseName))
      throw new Error('Use a dedicated database.');
    const ctx = { config, store: await initStore(db), now: Date.now };
    ctx.audit = makeAudit(ctx);
    const target = await ctx.store.users.findOne({ email: email.data });
    const result = await setAdministrator(ctx, target, operation);
    console.log(result.message + ' Sign in again to continue.');
    if (!result.logStored)
      console.warn(
        'Central admin log could not be written. Latest change is stored with the account.'
      );
  } catch (error) {
    if (error.status) console.error(error.message);
    else
      console.error(
        'Administrator operation failed. Check database connection and private configuration.'
      );
    process.exitCode = 1;
  } finally {
    if (client) await client.close();
  }
}
