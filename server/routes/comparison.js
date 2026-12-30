import { Router } from 'express';
import { performance } from 'node:perf_hooks';
import { body, HttpError } from '../http.js';
import { z } from 'zod';
import { algorithms, settings, hashPassword, verifyPassword } from '../auth/hashes.js';

export const samplePassword = 'Keyhaven demo only: lilac river comet 927';
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
export function comparisonRoutes({ auth, limits }) {
  const api = Router();
  let running = false;
  api.post('/comparison', auth.required, limits.byIp('comparison', 2), async (req, res) => {
    body(req, z.object({}).strict()); // Fixed public sample only; no real password input.
    await limits.consume('comparison-account', req.auth.user._id, 2, 60);
    if (running)
      throw new HttpError(429, 'A comparison is already running. Try again shortly.', 10);
    running = true;
    try {
      const rows = [];
      for (const algorithm of algorithms) {
        const warmup = await hashPassword(samplePassword, algorithm);
        await verifyPassword(samplePassword, warmup);
        const hashes = [],
          verifies = [];
        let output;
        for (let i = 0; i < 3; i++) {
          const beforeHash = performance.now();
          output = await hashPassword(samplePassword, algorithm);
          hashes.push(performance.now() - beforeHash);
          const beforeVerify = performance.now();
          if (!(await verifyPassword(samplePassword, output)))
            throw new Error('Comparison verification failed');
          verifies.push(performance.now() - beforeVerify);
        }
        rows.push({
          algorithm,
          ...settings[algorithm],
          output,
          hashMs: median(hashes),
          verifyMs: median(verifies),
        });
      }
      res.json({
        samplePassword,
        runs: 3,
        warmups: 1,
        measuredAt: new Date().toISOString(),
        runtime: process.version,
        platform: process.platform + '/' + process.arch,
        rows,
      });
    } finally {
      running = false;
    }
  });
  return api;
}
