import bcrypt from 'bcrypt';
import argon2 from 'argon2';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from '../http.js';

const scrypt = promisify(scryptCallback);
const argonOptions = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
};
const scryptOptions = { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
export const algorithms = ['bcrypt', 'argon2id', 'scrypt'];
export const settings = {
  bcrypt: { parameters: 'cost=12', memory: 'No configurable memory cost; not memory-hard' },
  argon2id: { parameters: 'm=19456 KiB, t=2, p=1, output=32 bytes', memory: '19 MiB configured' },
  scrypt: {
    parameters: 'N=131072, r=8, p=1, output=32 bytes',
    memory: 'Approx. 128 MiB working memory; 160 MiB API ceiling',
  },
};
let active = 0;
async function limited(work) {
  // Bound expensive work instead of building an unbounded memory/CPU queue.
  if (active >= 2) throw new HttpError(503, 'Password service is busy. Please retry shortly.');
  active++;
  try {
    return await work();
  } finally {
    active--;
  }
}
export function algorithmOf(encoded) {
  if (/^\$2[ab]\$\d\d\$/.test(encoded)) return 'bcrypt';
  if (encoded.startsWith('$argon2id$')) return 'argon2id';
  if (encoded.startsWith('$scrypt$')) return 'scrypt';
  return 'unknown';
}
export async function hashPassword(password, algorithm) {
  return limited(async () => {
    if (algorithm === 'bcrypt') return bcrypt.hash(password, 12); // Library generates a fresh salt.
    if (algorithm === 'argon2id')
      return argon2.hash(password, { ...argonOptions, salt: randomBytes(16) });
    if (algorithm !== 'scrypt') throw new Error('Unknown password algorithm.');
    const salt = randomBytes(16);
    const derived = await scrypt(password, salt, 32, scryptOptions);
    return '$scrypt$N=131072,r=8,p=1$' + salt.toString('hex') + '$' + derived.toString('hex');
  });
}
export async function verifyPassword(password, encoded) {
  if (typeof encoded !== 'string' || encoded.length > 512) return false;
  return limited(async () => {
    const algorithm = algorithmOf(encoded);
    // Recompute bcrypt with the stored salt, then compare fixed-length bytes.
    if (algorithm === 'bcrypt') {
      const cost = Number(encoded.slice(4, 6));
      if (cost < 4 || cost > 16 || !/^\$2[ab]\$\d\d\$[./A-Za-z0-9]{53}$/.test(encoded))
        return false;
      const candidate = await bcrypt.hash(password, encoded);
      return timingSafeEqual(Buffer.from(candidate), Buffer.from(encoded));
    }
    if (algorithm === 'argon2id') {
      // Only this app's bounded Argon2id settings are accepted.
      if (
        !/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/.test(encoded)
      )
        return false;
      // The Argon2 library uses a constant-time digest comparison.
      return argon2.verify(encoded, password);
    }
    const parts = /^\$scrypt\$N=131072,r=8,p=1\$([a-f0-9]{32})\$([a-f0-9]{64})$/.exec(encoded);
    if (!parts) return false;
    const derived = await scrypt(password, Buffer.from(parts[1], 'hex'), 32, scryptOptions);
    return timingSafeEqual(derived, Buffer.from(parts[2], 'hex'));
  });
}
