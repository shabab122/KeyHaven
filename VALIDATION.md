# Validation — Keyhaven 2.1.0

Date: 30 December 2026. Source: supplied v2.0 archive keyhaven-final.zip.
The original course archive was not altered.

## Actually executed

- Fresh dependency installation with npm ci --include=dev: passed.
- Production React/esbuild compilation: passed (approximately 1 MiB JS bundle, inherited password-strength library contributes substantially; bundle optimization is future work).
- Runtime dependency audit via npm audit --omit=dev --audit-level=moderate: 0 known vulnerabilities reported at the time of the check. This is not a comprehensive security audit.
- Node 24.24.0, isolated MongoDB 7.0.28 on loopback: 26 tests passed, 0 failed, 0 skipped. The tests use a fake mail sender and isolated random databases; existing course data was never used.
  - All original 18 cases remain covered: three hash algorithms, bcrypt legacy compatibility, sessions, rate limits, OTP code/expiry/resend/lockout/race handling, SMTP failure and benchmark.
  - Eight additional lifecycle cases: verified registration and replay/race, replacement/expiry, reset and session revocation, change password, protected email change and profile update, legacy account email verification, independent recovery key and recent MFA requirement.
- Headless Chromium browser smoke test with real React build, real isolated MongoDB and injected fake mail: passed registration, same-tab email-link opening, login, profile edit, password change, forgot/reset, email change/confirmation, and login with updated email. The initial same-tab fragment navigation bug was fixed and test rerun. Desktop (1440px) and mobile (390px) layouts inspected; no horizontal overflow on mobile settings/dashboard and no uncaught page errors in that smoke flow.
- Archive inventory checked against v2.0; no tracked source file removed. No .env, node_modules, dist, .data, private credentials, test database or screenshots are bundled.

## Still requires verification

- Real Gmail SMTP authentication/delivery, email client link behavior and actual latency: requires your own private SMTP credentials; not attempted.
- Browser OTP enrollment and recovery-key UI were not part of the browser smoke path; API behavior is integration-tested. Validate these manually with the README checklist.
- Broader browser/device/accessibility coverage, end-to-end production HTTPS, concurrency/load tests, durable queue, real backup recovery and independent security review are future work.
- This is a local/staging-oriented development milestone, not a claim of production certification or absolute security.

Source archive SHA-256: b60bc8cb8ce5d6f8fe98d0f167a2fab6be79f47cb480ba3a1c2e595b2aa30b8f
