# Keyhaven — Validation

**Date:** 31 December 2026

The final local release was built from the verified previous source archive (SHA-256: c8399dafb74c71ab600224a749f3e267313f5ef26d884d09da27b93a5870b99a). All 83 prior source files were retained. The pinned dependency graph was unchanged.

## Executed checks

| Check                                       | Result                                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Production React/esbuild build              | Successful                                                                                                         |
| Full automated suite (`npm test`)           | 59 passed, 0 failed                                                                                                |
| Live MongoDB integration                    | Successful, isolated MongoDB 7.0.14                                                                                |
| Browser UI with controlled API responses    | Interaction checks passed                                                                                          |
| Automated accessibility audit               | 24 screen/state scans, no violations in selected WCAG 2.0/2.1 A/AA axe rules                                       |
| Final responsive dashboard recheck          | 320, 390 and 1024 px; no automated violations or horizontal overflow                                               |
| Actual browser + Express + MongoDB workflow | Registration, login, privacy preference, JSON export, second-session revocation, and account deletion/purge passed |
| Virtual WebAuthn authenticator              | Passkey enrollment, passwordless assertion, authenticated session and protected dashboard rendering passed         |
| npm audit                                   | 0 vulnerabilities reported                                                                                         |

### Regression coverage

The full test suite ran under Node.js 24.24.0 against an ephemeral, loopback-only MongoDB instance. It covered password hashing and legacy hash compatibility, registration and email ownership, password policy, password and OTP rate limits, email OTP, reset and recovery, TOTP encryption and replay protection, backup-code concurrency, WebAuthn challenge validation, session expiry and revocation, scoped security activity, RBAC, administrator actions, owner-scoped export, and durable deletion.

The browser checks exercised the built frontend with synthetic and actual API flows, including desktop/mobile navigation, responsive content, skip navigation, form labels, password visibility, modal focus/Escape/restoration, alert acknowledgement, profile updates, download, deletion confirmation, and auditor read-only presentation. Desktop and mobile screenshots were inspected. No uncaught page errors were reported in the synthetic UI audit.

## Boundaries

- SMTP was exercised using the test fixture's controlled sender rather than a real inbox or user credentials. Configure and test your own SMTP credentials locally.
- A browser-provided virtual authenticator verified WebAuthn; physical security keys, specific devices and biometric hardware were not tested. One initial virtual-authenticator run verified the assertion but timed out waiting for dashboard navigation; subsequent tests verified the authenticated session and successful protected dashboard rendering.
- Automated accessibility checks cannot establish full WCAG conformance; manual screen-reader and additional browser/device testing remain valuable.
- The inherited approximately 1.1 MB minified JS bundle warning remains; no new dependency was added.
- Account deletion cleanup is retryable but not transactional across collections. External backups, prior downloads, delivered emails and external authenticator copies remain outside the cleanup; in-flight records may persist until expiry. Use disposable accounts for deletion tests.
- No deployment, production infrastructure, independent penetration test, or legal compliance assessment was performed. This is a completed local-development project, not a guarantee of production security.

## Local verification

With a private configuration and isolated MongoDB running, use `npm ci --include=dev`, `npm run build`, `npm test`, then `npm start`. Verify live SMTP delivery and your preferred authenticator on your own device before relying on them. Keep the private application key and database configuration unchanged when updating. Never downgrade a database containing pending deletion requests to older code that does not enforce that state.
