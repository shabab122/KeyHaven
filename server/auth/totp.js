import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { TOTP, Secret } from 'otpauth';

export function sealSecret(config, userId, secret) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', config.totpKey, iv);
  cipher.setAAD(Buffer.from('keyhaven/totp/' + userId));
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((x) => x.toString('base64url')).join('.');
}
export function openSecret(config, userId, sealed) {
  const [iv, tag, ciphertext] = sealed.split('.').map((x) => Buffer.from(x, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', config.totpKey, iv);
  decipher.setAAD(Buffer.from('keyhaven/totp/' + userId));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
export function newTotp(label) {
  return new TOTP({
    issuer: 'Keyhaven',
    label,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: new Secret({ size: 20 }),
  });
}
export function acceptedStep(secret, code, time, lastStep = -1) {
  const totp = new TOTP({
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secret),
  });
  const delta = totp.validate({ token: code, timestamp: time, window: 1 });
  const step = Math.floor(time / 30000) + (delta ?? 0);
  return delta === null || step <= lastStep ? null : step;
}
