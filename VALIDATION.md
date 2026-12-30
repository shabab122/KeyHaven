# Validation — Keyhaven 2.2.0

Date: 30 December 2026. Source: supplied Keyhaven_v2.1.0.zip (unaltered).
Source SHA-256: 3b2f9690237990709d3baf3c2942063165828ea18cfd277aa68b70d19016ba43

## Actually executed

- Installation of pinned new dependencies and successful production React/esbuild bundle compilation (1.1 MB JS; size warning remains, largely due to inherited password strength estimation).
- Runtime dependency audit (npm audit --omit=dev --audit-level=moderate): zero known vulnerabilities reported at the time of the check. This is not an independent security assessment.
- Node 24.24.0, isolated MongoDB 7.0.28: 34 tests passed, 0 failed, 0 skipped. All 26 prior tests passed. Eight new cases cover TOTP encryption and tamper rejection; setup, replay, expiration and bounded attempts; strong-policy precedence; concurrent backup-code consumption/rotation; recovery proof and factor preservation; passkey challenge expiry/origin boundary/malformed assertion handling; session list, scope, revocation and expiry.
- Actual browser/client/server integration on localhost with an injected fake mail sender and Chromium CDP virtual WebAuthn authenticator: verified registration, TOTP setup QR and confirmation, backup code sign-in, passkey registration, passwordless and password-bound passkey sign-in, and rejection of replayed assertions. Desktop Security and Devices pages reviewed visually. Browser smoke testing also confirmed two independent sessions, bulk remote revocation, no horizontal overflow on the 390px mobile Security and Devices screens, and no uncaught page errors. Virtual user verification does not demonstrate actual biometric/PIN hardware behavior.
- Original archive compared with v2.2 source inventory; no original tracked file removed. No .env, dist, node_modules, private data, test database or screenshots included.

## Still requires verification

- Real Gmail SMTP and delivery, real authenticator app scanning and physical platform/security-key compatibility.
- Production HTTPS domain, broader browser/device and accessibility coverage, distributed deployment, load/concurrency testing beyond the included integration cases, backup restore rehearsal and independent security review.
- Do not downgrade to an older server against a database containing v2.2 strong-factor enrollments: prior versions cannot enforce the new policy.
- This is a local/staging development milestone, not a certified or independently audited production-ready product.
