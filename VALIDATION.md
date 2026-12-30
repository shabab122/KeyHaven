# Validation — Keyhaven 2.3.0

Date: 30 December 2026. Source: immutable supplied Keyhaven_v2.2.0.zip.
Source SHA-256: 6627ae19857470263b6c3f8b7f1bcf08de3bb12f935f037309f0e9c76c71c1d5

## Executed

- Production React/esbuild bundle build succeeded with the previously installed pinned dependencies. Inherited ~1.1 MB JavaScript size warning remains.
- Node v24.24.0: 10 non-MongoDB tests passed (5 new audit unit tests, 1 new real-HTTP router test with test doubles, 4 inherited hash tests). The new tests exercise rule behavior, redaction, retention windows and audit failure isolation using an in-memory test double.
- Attempted both new MongoDB integration tests. Both stopped at fixture setup with MongoServerSelectionError: connect ECONNREFUSED 127.0.0.1:27017. No MongoDB server or executable was available in the current workspace. The actual integration assertions have not executed; the complete prior integration suite was not rerun.
- Chromium browser smoke test against a synthetic Activity API fixture: desktop and 390px mobile layouts, filtering, read/mark-all controls, no horizontal overflow or page errors. Both screenshots inspected. This verifies the built frontend against mock responses, not a live MongoDB-backed application.
- No new npm dependencies added; no current vulnerability audit or independent security review was performed.

## Required before release acceptance

- Start an isolated local MongoDB 7+ server and run npm test. Confirm both new integration tests and all 34 previous tests pass plus the 5 new unit tests and 1 HTTP-router test.
- Test real SMTP/configuration, physical passkeys/authenticator hardware, existing account migration, mobile layouts and accessibility; review with a security professional before production use.
- Verify actual MongoDB TTL/index creation and behavior, longer retention workload, concurrent traffic, database backup/restore, production HTTPS, and log outage behavior.

This is a development build, not a regression-certified or production-ready release.
