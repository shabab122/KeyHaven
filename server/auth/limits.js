import { lookup } from './secrets.js';
import { HttpError } from '../http.js';

// MongoDB updates each counter atomically. The application enforces the
// deadline itself, even before MongoDB removes expired rows in the background.
export function makeLimits({ store, config, now }) {
  const { limits } = store;
  const key = (scope, value) => lookup(config, 'limit:' + scope, value);
  function slowDown(record) {
    const seconds = Math.max(1, Math.ceil((record.expiresAt.getTime() - now()) / 1000));
    throw new HttpError(429, 'Too many attempts. Wait before trying again.', seconds);
  }
  async function bump(id, seconds, lockAt = 0) {
    const time = new Date(now());
    const end = new Date(time.getTime() + seconds * 1000);
    const active = { $gt: [{ $ifNull: ['$expiresAt', new Date(0)] }, time] };
    const pipeline = [
      {
        $set: {
          count: { $cond: [active, { $add: ['$count', 1] }, 1] },
          expiresAt: { $cond: [active, '$expiresAt', end] },
        },
      },
    ];
    if (lockAt)
      pipeline.push({
        $set: {
          expiresAt: {
            $cond: [
              { $eq: ['$count', lockAt] },
              new Date(time.getTime() + config.lockSeconds * 1000),
              '$expiresAt',
            ],
          },
        },
      });
    try {
      return await limits.findOneAndUpdate({ _id: id }, pipeline, {
        upsert: true,
        returnDocument: 'after',
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      return limits.findOneAndUpdate({ _id: id }, pipeline, {
        returnDocument: 'after',
        upsert: true,
      });
    }
  }
  function byIp(scope, max, seconds = 60) {
    return async (req, res, next) => {
      const state = await bump(key(scope, req.ip), seconds);
      if (state.count > max) slowDown(state);
      next();
    };
  }
  function byAccount(scope, account) {
    const _id = key(scope, account);
    return {
      async check() {
        const blocked = await limits.findOne({
          _id,
          expiresAt: { $gt: new Date(now()) },
          count: { $gte: config.maxFailures },
        });
        if (blocked) slowDown(blocked);
      },
      async fail() {
        const record = await bump(_id, 600, config.maxFailures);
        if (record.count >= config.maxFailures) slowDown(record);
      },
      clear: () => limits.deleteOne({ _id, count: { $lt: config.maxFailures } }),
    };
  }
  async function consume(scope, value, max, seconds) {
    const state = await bump(key(scope, value), seconds);
    if (state.count > max) slowDown(state);
  }
  return { byIp, byAccount, consume };
}
