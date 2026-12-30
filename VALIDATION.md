# Validation — Keyhaven 2.4.0

Date: 31 December 2026. Source: verified existing Keyhaven_v2.3.0.zip (user confirmed the previous release worked locally).
Source SHA-256: 7ac3a9cbe521671ad4f0f304c73f163c40b8557b77cf37e1bcb3d07331fc463d

## Actually executed

- Production React/esbuild bundle build succeeded with previously installed pinned dependencies. Inherited ~1.1 MB JavaScript size warning remains. No new npm dependencies.
- Node v24.24.0: 20 non-MongoDB tests passed (9 new V2.4 tests: six policy/action/projection tests, one real-HTTP admin-router test using test doubles, two authentication/suspension tests; 11 existing tests including V2.3 audit tests, HTTP activity router, password hashing and TOTP encryption).
- New test coverage: default/unknown roles; strong, weak, backup, suspended and stale staff sessions; auditor read-only permissions; strict admin request schema and origin protection; protected admin targets; role promotion eligibility; optimistic versions; session/challenge invalidation behavior; CLI service grant/revoke; sanitized views; central log outage boundary.
- Chromium built-frontend smoke against a synthetic API fixture: desktop and 390px mobile layouts, user search, password error/confirmation modal, suspend/restore, role change, administration log and read-only auditor presentation. All screenshots visually inspected; no horizontal mobile overflow or uncaught page errors. Does not demonstrate real MongoDB-backed browser integration.
- Attempted both new live-MongoDB integration tests. Both stopped during fixture setup with MongoServerSelectionError: connect ECONNREFUSED 127.0.0.1:27017. MongoDB is not installed/running in this workspace. Their live database assertions and the rest of the inherited integration suite were not executed.
- No new vulnerability audit or independent security assessment.

## Required before release acceptance

Run npm test against an isolated local MongoDB 7+ server. Verify real user registration, first operator provisioning, role transitions, MFA/passkey sign-in, session revocation, suspension/restoration, expired admin mutations, administrative events and previous authentication features. Confirm actual MongoDB indexes and central TTL behavior. Perform broader accessibility and concurrency/load testing, production deployment hardening and independent security review before a public deployment.

This is a development build. The actual MongoDB-backed admin workflows need local confirmation; the browser smoke used mock responses.
