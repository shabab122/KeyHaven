import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const template = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
const file = new URL('../.env', import.meta.url);
try {
  const content = template.replace('APP_KEY=', 'APP_KEY=' + randomBytes(32).toString('hex'));
  writeFileSync(file, content, { flag: 'wx', mode: 0o600 });
  console.log('Created .env. Keep it private and back it up separately from the database.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('Using existing .env without changing any keys.');
}
