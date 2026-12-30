import express from 'express';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import { initStore } from './db/store.js';
import { handleError, protectWrites } from './http.js';
import { makeLimits } from './auth/limits.js';
import { makeCredentials } from './auth/credentials.js';
import { accountRoutes } from './routes/account.js';
import { makeMailSender } from './auth/mail.js';
import { makeEmailOtp } from './auth/email-otp.js';
import { emailRoutes } from './routes/email.js';
import { makeAccountLinks } from './auth/account-links.js';
import { lifecycleRoutes } from './routes/lifecycle.js';
import { makeAdvancedChallenges } from './auth/advanced-challenges.js';
import { advancedRoutes } from './routes/advanced.js';
import { sessionsRoutes } from './routes/sessions.js';
import { makeAudit } from './auth/audit.js';
import { activityRoutes } from './routes/activity.js';
import { adminRoutes } from './routes/admin.js';
import { staffPermission } from './auth/rbac.js';
import { privacyRoutes } from './routes/privacy.js';
import { createDeletionWorker } from './privacy/deletion.js';
import { comparisonRoutes } from './routes/comparison.js';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
export async function createApp(
  db,
  config,
  { now = Date.now, sendMail = makeMailSender(config) } = {}
) {
  const app = express();
  app.disable('x-powered-by');
  const ctx = { config, store: await initStore(db), now, sendMail };
  ctx.audit = makeAudit(ctx);
  ctx.auth = makeCredentials(ctx);
  ctx.limits = makeLimits(ctx);
  ctx.advanced = makeAdvancedChallenges(ctx);
  ctx.otp = makeEmailOtp(ctx);
  ctx.accountLinks = makeAccountLinks(ctx);
  app.locals.deletionWorker = createDeletionWorker(ctx);

  app.use(
    helmet({
      strictTransportSecurity: config.secure,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          connectSrc: ["'self'"],
          scriptSrc: ["'self'"],
          objectSrc: ["'none'"],
          styleSrc: ["'self'"],
          fontSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'self'"],
          upgradeInsecureRequests: config.secure ? [] : null,
        },
      },
      referrerPolicy: { policy: 'no-referrer' },
    })
  );
  app.use(
    '/api',
    protectWrites(config.origin),
    express.json({ limit: '32kb', strict: true }),
    await accountRoutes(ctx),
    lifecycleRoutes(ctx),
    advancedRoutes(ctx),
    sessionsRoutes(ctx),
    activityRoutes(ctx),
    adminRoutes(ctx),
    privacyRoutes(ctx),
    emailRoutes(ctx),
    comparisonRoutes(ctx),
    (req, res) => res.status(404).json({ message: 'Unknown API route.' })
  );
  app.use('/assets', express.static(root + 'assets', { index: false, fallthrough: false }));
  const shell = (req, res) => res.set('Cache-Control', 'no-store').sendFile(root + 'index.html');
  app.get(
    ['/dashboard', '/comparison', '/settings', '/security', '/sessions', '/activity', '/privacy'],
    async (req, res) => {
      res.set('Cache-Control', 'no-store');
      if (!(await ctx.auth.identify(req))) return res.redirect(303, '/login');
      shell(req, res);
    }
  );
  app.get('/admin', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const identity = await ctx.auth.identify(req);
    if (!identity) return res.redirect(303, '/login');
    if (!staffPermission(identity, 'overview')) return res.redirect(303, '/dashboard');
    shell(req, res);
  });
  app.get(['/', '/login', '/register', '/forgot', '/reset'], shell);
  app.use((req, res) => res.status(404).send('Page not found.'));
  app.use(handleError);
  return app;
}
