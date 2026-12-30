import { createHmac } from 'node:crypto';

export function readConfig(env = process.env) {
  const mode = env.AUTH_MODE ?? 'session';
  if (mode !== 'session') throw new Error('Only session mode is available in this prototype.');
  if (!/^[a-f0-9]{64}$/i.test(env.APP_KEY ?? ''))
    throw new Error('Missing private APP_KEY. Run npm run setup on first use.');
  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');
  const origin = env.ORIGIN ?? 'http://127.0.0.1:' + port;
  const url = new URL(origin);
  const secure = url.protocol === 'https:';
  if (
    url.origin !== origin ||
    (!secure && !['http://127.0.0.1:' + port, 'http://localhost:' + port].includes(origin))
  ) {
    throw new Error('Set ORIGIN to the exact origin. Only local development may use HTTP.');
  }
  if (!secure && env.NODE_ENV === 'production')
    throw new Error('Production requires an HTTPS origin.');
  const derive = (label) =>
    createHmac('sha256', Buffer.from(env.APP_KEY, 'hex'))
      .update('keyhaven/v1/' + label)
      .digest();
  return Object.freeze({
    mode,
    port,
    origin,
    secure,
    uri: env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/keyhaven_60',
    lookupKey: derive('lookup'),
    cost: 12,
    sessionSeconds: 1800,
    maxFailures: 5,
    lockSeconds: 300,
  });
}
