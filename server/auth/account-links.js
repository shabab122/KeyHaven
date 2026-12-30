import { lookup, randomId } from './secrets.js';
import { HttpError } from '../http.js';

export const verifiedEmail = (user) =>
  Boolean(user?.emailVerifiedAt || user?.emailTwoFactor === true);
const invalid = () =>
  new HttpError(400, 'This link is invalid, expired or already used. Request a new one.');
const routes = { register: '/register', reset: '/reset', verify: '/settings', change: '/settings' };

export function makeAccountLinks({ store, config, now, sendMail }) {
  const { accountLinks: links } = store;
  const tokenHash = (raw) => lookup(config, 'account-link', raw);
  // Public requests respond before email/account lookups to avoid enumeration via SMTP timing.
  // Bounded, in-process work: no unlimited task queue, no credential/URL logging.
  let active = 0;
  const queue = [];
  function enqueue(work) {
    if (queue.length >= 24) throw new HttpError(503, 'Email service is busy. Try again shortly.');
    queue.push(work);
    setImmediate(drain);
  }
  function drain() {
    while (active < 2 && queue.length) {
      active++;
      Promise.resolve()
        .then(queue.shift())
        .catch(() => {
          console.warn('Account email job did not complete.');
        })
        .finally(() => {
          active--;
          drain();
        });
    }
  }
  async function issue({ purpose, email, user = null, binding = null }) {
    const raw = randomId();
    const time = new Date(now());
    const id = lookup(config, 'account-link:' + purpose, user?._id ?? email);
    const row = {
      purpose,
      email,
      userId: user?._id ?? null,
      version: user?.version ?? null,
      binding,
      tokenHash: tokenHash(raw),
      status: 'ready',
      expiresAt: new Date(now() + 15 * 60 * 1000),
      resendAt: new Date(now() + 60 * 1000),
    };
    try {
      await links.findOneAndUpdate(
        { _id: id, resendAt: { $lte: time } },
        { $set: row },
        { upsert: true }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      throw new HttpError(429, 'Wait one minute before requesting another link.', 60);
    }
    // Fragment avoids sending the token in the initial HTTP request or Referer.
    const url =
      config.origin + routes[purpose] + '#' + new URLSearchParams({ purpose, token: raw });
    try {
      await sendMail({ to: email, purpose: 'link-' + purpose, url });
    } catch {
      await links.updateOne({ _id: id, tokenHash: row.tokenHash }, { $set: { status: 'failed' } });
      throw new HttpError(503, 'Email could not be sent. Wait one minute and try again.');
    }
  }
  async function inspect(raw, purpose) {
    const row = await links.findOne({
      tokenHash: tokenHash(raw),
      purpose,
      status: 'ready',
      expiresAt: { $gt: new Date(now()) },
    });
    if (!row) throw invalid();
    return row;
  }
  async function consume(row) {
    const result = await links.updateOne(
      {
        _id: row._id,
        tokenHash: row.tokenHash,
        status: 'ready',
        expiresAt: { $gt: new Date(now()) },
      },
      { $set: { status: 'used' }, $unset: { tokenHash: '' } }
    );
    if (!result.matchedCount) throw invalid();
  }
  function notify(to, purpose) {
    // Security alerts are best effort; a full mail queue must not undo a committed update.
    try {
      enqueue(() => sendMail({ to, purpose }));
    } catch {
      console.warn('Account notification queue is full.');
    }
  }
  return { issue, inspect, consume, enqueue, notify };
}
