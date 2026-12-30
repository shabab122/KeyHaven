import { randomInt, createHmac, timingSafeEqual } from 'node:crypto';
import { lookup, randomId } from './secrets.js';
import { isSuspended } from './rbac.js';
import { hasStrong } from './factor-policy.js';
import { HttpError } from '../http.js';

export function makeEmailOtp({ store, config, now, auth, limits, sendMail, audit }) {
  const digest = (row, code) =>
    createHmac('sha256', config.otpKey)
      .update(JSON.stringify([row._id, row.generation, row.userId, row.purpose, code]))
      .digest('hex');
  const invalid = () =>
    new HttpError(401, 'Code expired, already used or unavailable. Start again.');

  async function send(res, user, purpose, binding = null, raw = randomId()) {
    await limits.byAccount('email-otp', user._id).check();
    await limits.consume('email-send', user._id, 10, 3600);
    const row = {
      _id: lookup(config, 'otp:' + purpose, user._id),
      userId: user._id,
      version: user.version,
      purpose,
      binding,
      tokenHash: lookup(config, 'step', raw),
      generation: randomId(),
      attempts: 0,
      status: 'sending',
      expiresAt: new Date(now() + config.challengeSeconds * 1000),
      resendAt: new Date(now() + config.resendSeconds * 1000),
    };
    const code = String(randomInt(0, 1000000)).padStart(6, '0');
    row.codeHash = digest(row, code); // Only this keyed digest is persisted.
    try {
      // One row per account/purpose. Replacing it immediately cancels the old code.
      await store.challenges.findOneAndUpdate(
        { _id: row._id, resendAt: { $lte: new Date(now()) } },
        { $set: Object.fromEntries(Object.entries(row).filter(([k]) => k !== '_id')) },
        { upsert: true }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      const current = await store.challenges.findOne({ _id: row._id });
      const seconds = Math.max(
        1,
        Math.ceil(((current?.resendAt?.getTime() ?? now() + 60000) - now()) / 1000)
      );
      throw new HttpError(429, 'Wait before requesting another email code.', seconds);
    }
    try {
      await sendMail({ to: user.email, code, purpose });
    } catch {
      await store.challenges.updateOne(
        { _id: row._id, generation: row.generation },
        { $set: { status: 'failed' }, $unset: { codeHash: '' } }
      );
      throw new HttpError(
        503,
        'Email could not be sent. Check SMTP settings or connection. Wait 60 seconds, then try again. No code is valid.'
      );
    }
    const saved = await store.challenges.updateOne(
      { _id: row._id, generation: row.generation, status: 'sending' },
      { $set: { status: 'ready' } }
    );
    if (!saved.matchedCount) throw invalid();
    auth.setStep(res, raw); // Pending proof only; this does not authenticate the browser.
    return {
      message: 'Code sent to your email. Check your inbox and spam folder.',
      resendAfter: config.resendSeconds,
    };
  }
  async function pending(req, purpose, binding = null) {
    const raw = auth.stepToken(req);
    if (!raw) throw invalid();
    const row = await store.challenges.findOne({
      tokenHash: lookup(config, 'step', raw),
      purpose,
      binding,
      status: { $in: ['ready', 'failed', 'sending'] },
      expiresAt: { $gt: new Date(now()) },
    });
    if (!row) throw invalid();
    const user = await store.users.findOne({ _id: row.userId, version: row.version });
    if (
      !user ||
      isSuspended(user) ||
      (purpose === 'login' && (!user.emailTwoFactor || hasStrong(user))) ||
      (purpose === 'enable' && (user.emailTwoFactor || hasStrong(user)))
    )
      throw invalid();
    return { row, user, raw };
  }
  async function resend(req, res, purpose, binding = null) {
    const { user, raw } = await pending(req, purpose, binding);
    return send(res, user, purpose, binding, raw);
  }
  async function verify(req, purpose, code, binding = null) {
    const { row, user } = await pending(req, purpose, binding);
    const guard = limits.byAccount('email-otp', user._id);
    await guard.check();
    // Reserve an attempt atomically; concurrent requests share the five-try budget.
    const reserved = await store.challenges.findOneAndUpdate(
      {
        _id: row._id,
        generation: row.generation,
        status: 'ready',
        attempts: { $lt: 5 },
        expiresAt: { $gt: new Date(now()) },
      },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after' }
    );
    if (!reserved) throw invalid();
    const matches = timingSafeEqual(
      Buffer.from(reserved.codeHash, 'hex'),
      Buffer.from(digest(reserved, code), 'hex')
    );
    if (!matches) {
      try {
        await guard.fail();
      } finally {
        if (purpose === 'login') await audit.failure('factor.failed', user._id, req, 'email-otp');
      }
      throw new HttpError(401, 'Incorrect email code. Maximum five attempts.');
    }
    // A conditional state transition lets only one request consume a correct code.
    const used = await store.challenges.updateOne(
      {
        _id: row._id,
        generation: row.generation,
        status: 'ready',
        expiresAt: { $gt: new Date(now()) },
      },
      { $set: { status: 'used' }, $unset: { codeHash: '' } }
    );
    if (!used.matchedCount) throw invalid();
    await guard.clear();
    return user;
  }
  async function loginStatus(req) {
    try {
      const { row } = await pending(req, 'login');
      return { resendAfter: Math.max(0, Math.ceil((row.resendAt.getTime() - now()) / 1000)) };
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) return null;
      throw error;
    }
  }
  return { send, resend, verify, loginStatus };
}
