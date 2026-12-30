# Validation — 29 December 2026

Source: original Keyhaven_MERN_Final.zip, not keyhaven-60.
Source SHA-256: f923124acfcdfc5a718fd19f49615b54fc8f6291aa3762b93d5d85095cdc4dbb.

Executed in the build workspace, on Linux with Node.js v24.24.0 and MongoDB 7.0.28:

- Fresh `npm ci --include=dev`: passed.
- `npm run build`: passed.
- `npm audit --omit=dev`: reported 0 known vulnerabilities at the time of the check.
- `npm test`: 18 passed, 0 failed, 0 skipped. Real isolated MongoDB collections; injected fake email sender. Includes all three password algorithms, original bcrypt compatibility, session login/logout/expiry, password lockout, enrollment, pending-login protection, code expiry, single use, concurrent consumption, resend cancellation/cooldown, five wrong attempts, resend-resistant OTP lockout, SMTP failure and comparison access/limits.
- Private setup: generated key, .env mode 0600, SMTP credentials blank, second setup preserved existing .env.
- Archive checks: no .env, dependencies, database files or former factor/token dependencies.

Not verified here:

- Real Gmail SMTP authentication, inbox arrival or delivery latency: no private credentials used.
- Browser UI interaction: the cloud browser could not connect to the local preview. The bundled frontend compiled, but this is not an end-to-end browser pass.
- Your laptop's hash/verify times: run the comparison page locally. No laptop measurements are included or invented.

The sample comparison runs performed by automated tests were on the build machine. They are not evidence of your laptop performance and have not been put into a final presentation or report.
