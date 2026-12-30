import { randomBytes, createHmac } from 'node:crypto';

export const randomId = () => randomBytes(32).toString('base64url');
export const lookup = (config, kind, value) =>
  createHmac('sha256', config.lookupKey)
    .update(kind + ':' + value)
    .digest('hex');
