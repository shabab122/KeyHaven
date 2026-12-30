import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { MongoClient } from 'mongodb';
import { createApp } from '../server/app.js';
import { readConfig } from '../server/config.js';

// Only loopback and a fresh random test database; never reads your app's .env.
export async function fixture(passwordAlgorithm = 'argon2id', hostname = '127.0.0.1') {
  const port = Number(process.env.TEST_MONGO_PORT ?? 27017);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('Invalid TEST_MONGO_PORT');
  const client = new MongoClient('mongodb://127.0.0.1:' + port, { serverSelectionTimeoutMS: 4500 });
  const db = client.db('kh_test_' + randomBytes(12).toString('hex'));
  const server = createServer();
  let offset = 0;
  const now = () => Date.now() + offset;
  const advance = (seconds) => {
    offset += seconds * 1000;
  };
  const mail = { sent: [], fail: false };
  const sendMail = async (message) => {
    if (mail.fail) throw new Error('Fake SMTP failure');
    mail.sent.push(message);
  };
  async function close() {
    if (server.listening) {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    }
    try {
      // Drop only the random database this fixture created.
      if (/^kh_test_[0-9a-f]{24}$/.test(db.databaseName)) await db.dropDatabase();
    } finally {
      await client.close();
    }
  }
  try {
    await client.connect();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const config = readConfig({
      PORT: server.address().port,
      ORIGIN: 'http://' + hostname + ':' + server.address().port,
      PASSWORD_ALGORITHM: passwordAlgorithm,
      APP_KEY: randomBytes(32).toString('hex'),
    });
    server.on('request', await createApp(db, config, { now, sendMail }));
    return { origin: config.origin, db, config, now, advance, close, mail };
  } catch (err) {
    await client.close();
    if (server.listening) server.close();
    throw err;
  }
}
export function browserClient(origin) {
  const cookies = new Map();
  async function request(method, path, data, customHeaders = {}) {
    const headers = {
      cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '),
      ...(method === 'POST'
        ? { origin, 'X-Keyhaven-Request': '1', 'Content-Type': 'application/json' }
        : {}),
      ...customHeaders,
    };
    const response = await fetch(origin + path, {
      method,
      headers,
      body: JSON.stringify(data),
      redirect: 'manual',
    });
    const freshCookies = response.headers.getSetCookie();
    for (const str of freshCookies) {
      const [name, value] = str.split(';')[0].split('=');
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
    const json = response.headers.get('Content-Type')?.includes('application/json')
      ? await response.json()
      : null;
    if (!json) await response.text();
    return { status: response.status, headers: response.headers, freshCookies, json };
  }
  return {
    cookies,
    get: (path) => request('GET', path),
    post: (path, data = {}, headers) => request('POST', path, data, headers),
  };
}
export const dummy = {
  name: 'Maya Rahman',
  email: 'maya@example.test',
  password: 'orchid seagull pebbles 572',
};
export const credentials = { email: dummy.email, password: dummy.password };
export const wrongCode = (code) => (code === '000000' ? '000001' : '000000');
export async function registered(t, algorithm) {
  const f = await fixture(algorithm);
  t.after(f.close);
  const c = browserClient(f.origin);
  const result = await c.post('/api/register', { email: dummy.email });
  if (result.status !== 202) throw new Error('Test registration request failed: ' + result.status);
  const { token } = await waitLink(f.mail, 'register');
  const complete = await c.post('/api/register/complete', {
    token,
    name: dummy.name,
    password: dummy.password,
  });
  if (complete.status !== 201) throw new Error('Test registration failed: ' + complete.status);
  return { ...f, c };
}
export async function enabled(t) {
  const f = await registered(t);
  await f.c.post('/api/login', credentials);
  await f.c.post('/api/email/enable');
  const result = await f.c.post('/api/email/confirm', { code: f.mail.sent.at(-1).code });
  if (result.status !== 200) throw new Error('Test enrollment failed: ' + result.status);
  await f.c.post('/api/logout');
  return f;
}

export async function waitLink(mail, purpose, start = 0) {
  for (let i = 0; i < 200; i++) {
    const message = mail.sent.slice(start).find((m) => m.purpose === 'link-' + purpose);
    if (message) {
      const url = new URL(message.url);
      return { token: new URLSearchParams(url.hash.slice(1)).get('token'), url: message.url };
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Test email link not delivered to fake sender: ' + purpose);
}
