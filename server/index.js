import { MongoClient } from 'mongodb';
import { createApp } from './app.js';
import { readConfig } from './config.js';

const config = readConfig();
const client = new MongoClient(config.uri, { serverSelectionTimeoutMS: 6500, maxPoolSize: 20 });
try {
  await client.connect();
  const db = client.db();
  if (['test', 'admin', 'config', 'local'].includes(db.databaseName))
    throw new Error('Use a dedicated database.');
  const app = await createApp(db, config);
  if (!config.smtp.user || !config.smtp.pass)
    console.log(
      'Registration, account links and email OTP require SMTP_USER and SMTP_PASS in your private .env.'
    );
  const server = app.listen(config.port, '127.0.0.1', () => {
    app.locals.deletionWorker.start();
    console.log('Keyhaven at ' + config.origin + ' | session | MongoDB connected');
  });
  server.on('error', async (err) => {
    console.error('Could not start HTTP server.', err.code);
    await client.close();
    process.exitCode = 1;
  });
  function stop() {
    server.close(async () => {
      await app.locals.deletionWorker.stop();
      await client.close();
    });
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch (error) {
  await client.close();
  console.error('Server startup failed.', error.name, error.code ?? '');
  if (error.name === 'MongoServerSelectionError') {
    console.error(
      'Cannot reach MongoDB. If mongod is installed, run bash scripts/mongo-local.sh in another terminal, then try again.'
    );
  } else {
    console.error('Check your database name, permissions and .env. See README.md.');
  }
  process.exitCode = 1;
}
