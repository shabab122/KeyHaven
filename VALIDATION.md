# Validation — Keyhaven 2.5.0

Date: 31 December 2026. Base: verified exact Keyhaven_v2.4.0.zip.
Base SHA-256: 622495f63c4f83a8674ca8ee4dc1bc2ff55688a0dc8c115e27a98ccc2ad6518a

## Actually executed

- Installed the existing pinned dependencies using npm ci with dev dependencies. No new runtime or dev dependencies.
- Production React/esbuild build passed. The inherited ~1.1 MB JS bundle size warning remains.
- Node v24.24.0: 24 non-MongoDB tests passed (19 inherited, five new).
  - `node --test --test-concurrency=1 tests/{privacy,rbac,suspension,admin-router,activity-router,audit,hashes}.test.js`: 23 passed.
  - `node --test tests/privacy-router.test.js`: one passed.
- New exercises: credential and ID exclusion from exports, export bounds, privacy default and input type, fresh sign-in window and enrolled factor rules, backup-code rejection, staff deletion restriction, version-checked deletion, pending-account management prohibition, cleanup scoping and retry after simulated failure, redacted admin references, user deletion last, same-origin protection, strict request schemas, verified password, no-store attachment, current-account query scoping, 202 response and revocation behavior using an actual HTTP server with database/auth test doubles.
- Attempted the new live-MongoDB integration test: stopped during fixture creation with MongoServerSelectionError (ECONNREFUSED 127.0.0.1:27017). MongoDB is not installed/running in this workspace. Its database assertions and inherited live-Mongo tests could not execute.
- Browser UI was not tested interactively: the chromium wrapper exists but the executable binary is missing. The JSX/CSS production build succeeded.
- No new npm vulnerability audit or independent security assessment. The V2.4 local acceptance result was not explicitly confirmed in this conversation.

## Required before acceptance

Test with a disposable account using an isolated, running local MongoDB server and the README V2.5 checklist; run npm test. Verify preference persistence, owner-only export, no secret fields, fresh authentication, backup-code restrictions, staff protection, irreversible deletion across multiple browsers, worker retry after restart, and preservation of unrelated records. Confirm MongoDB index setup and real admin-redaction behavior. Verify desktop/mobile UI and previous workflows. Do not test deletion on a real account you intend to retain.

This is a local development milestone, not production-ready or a legal erasure/compliance guarantee. Cleanup is not a distributed transaction: job delay, crash or in-flight writes can leave temporary records until their TTL expires. External backups, prior downloads, delivered emails and authenticator copies are outside cleanup. See README for boundaries and downgrade warning.
