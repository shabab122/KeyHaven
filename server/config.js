import { createHmac } from 'node:crypto';

export function readConfig(env = process.env) {
  if (!/^[a-f0-9]{64}$/i.test(env.APP_KEY ?? ''))
    throw new Error('Missing private APP_KEY. Run npm run setup.');
  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');
  const origin = env.ORIGIN ?? 'http://127.0.0.1:' + port;
  const url = new URL(origin);
  const secure = url.protocol === 'https:';
  if (
    url.origin !== origin ||
    (!secure && !['http://127.0.0.1:' + port, 'http://localhost:' + port].includes(origin))
  )
    throw new Error('Use an exact ORIGIN; HTTP is allowed only on loopback.');
  if (!secure && env.NODE_ENV === 'production') throw new Error('Production requires HTTPS.');
  const passwordAlgorithm = env.PASSWORD_ALGORITHM ?? 'argon2id';
  if (!['bcrypt', 'argon2id', 'scrypt'].includes(passwordAlgorithm))
    throw new Error('PASSWORD_ALGORITHM must be bcrypt, argon2id or scrypt.');
  const smtpPort = Number(env.SMTP_PORT ?? 465);
  if (![465, 587].includes(smtpPort)) throw new Error('SMTP_PORT must be 465 or 587.');
  const derive = (label) =>
    createHmac('sha256', Buffer.from(env.APP_KEY, 'hex'))
      .update('keyhaven/v1/' + label)
      .digest();
  return Object.freeze({
    port,
    origin,
    secure,
    passwordAlgorithm,
    uri: env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/keyhaven_final',
    lookupKey: derive('lookup'), // Keep the original lookup derivation for existing sessions.
    totpKey: derive('totp-encryption-v1'),
    rpId: url.hostname,
    passkeyAvailable: secure || url.hostname === 'localhost',
    idleSeconds: 900,
    otpKey: derive('email-otp'), // Separate key for short email codes.
    sessionSeconds: 1800,
    challengeSeconds: 300,
    resendSeconds: 60,
    maxFailures: 5,
    lockSeconds: 300,
    smtp: {
      host: env.SMTP_HOST ?? 'smtp.gmail.com',
      port: smtpPort,
      user: (env.SMTP_USER ?? '').trim(),
      pass: (env.SMTP_PASS ?? '').replace(/\s/g, ''),
    },
  });
}
