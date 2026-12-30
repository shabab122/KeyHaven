# Changelog

## 2.6.0 — Final local release

- Redesign authenticated navigation, dashboard, account access, and responsive layouts using a cohesive visual system.
- Add keyboard skip navigation, active-page semantics, accessible mobile navigation, visible focus, password visibility state, and dialog focus restoration.
- Improve password validation feedback, table keyboard access, contrast, touch targets, reduced-motion and forced-colors support.
- Enforce the existing absolute session deadline consistently across authenticated views without continuous polling.
- Consolidate documentation into a professional project README and complete local regression review. Deployment infrastructure is intentionally out of scope.

## 2.5.0 — Account privacy & data management

- Add authenticated Privacy page, persisted dashboard email-hiding preference, data retention information and owner-scoped personal data export.
- Require fresh eligible authentication and current password for sensitive privacy actions; reject backup-code sessions. Exports use explicit allowlists, bounded results and no-store responses.
- Add permanent self-deletion with exact confirmation, atomic disable/version rotation, durable delayed cleanup/retry worker and redaction of account references in retained admin logs.
- Prevent deletion-pending accounts from being restored or edited by existing RBAC operations. Staff accounts must be demoted before self-deletion.
- Add privacy policy, cleanup, HTTP/API and MongoDB integration tests. Keep existing dependencies and database records compatible. Refer to VALIDATION.md for actual test results.

## 2.4.0 — Administration and role-based access control

- Add user, auditor and admin roles evaluated server-side, strong staff-session access, and recent strong sign-in plus password confirmation for mutations.
- Add protected Administration console; overview counts, administrative action log, admin-only directory search and filters, pagination and action confirmation.
- Add user/auditor role changes, suspension/restoration and session invalidation with optimistic account-version checks.
- Add trusted local operator grant/revoke CLI; no HTTP route for admin provisioning and no web changes to administrator accounts.
- Add central 90-day administrative event history and target-owned high-severity alerts. Persist latest action with the account change.
- Enforce suspension on login, session validation/issuance, pending MFA and password recovery. Preserve previous password, passkey, TOTP, recovery and activity features.
- Add role policy, action service, HTTP authorization, credential suspension and MongoDB integration tests. See VALIDATION.md.

## 2.3.0 — Security intelligence, audit logs & alerts

- Add account-owned, time-limited audit history, with allowlisted event metadata, compound indexes, authenticated cursor pagination and alert acknowledgement.
- Add rule-based signals for unfamiliar coarse browser/OS, repeated sign-in failures, backup-code sign-in and sensitive account changes.
- Hook events into completed authentication, verified registration, account changes, session revocation and eligible failed verification. Preserve current authentication policy.
- Add responsive Activity page, dashboard entry point, summary counts and history filters.
- Add audit unit and MongoDB integration tests; see VALIDATION.md for what could actually run.

## 2.2.0 — Advanced authentication & device security

### Added

- Authenticator app (TOTP) enrollment, encrypted secrets and one-time step verification.
- WebAuthn passkey registration, passwordless and password-bound sign-in.
- Eight single-use backup codes, rotation and protected password recovery.
- Device/session listing, idle expiration, individual and bulk session revocation.
- Responsive Security and Devices pages, factor selection, recovery-code display.
- Eight new automated integration cases; retained all earlier tests.

### Changed

- Strong methods override legacy email OTP as the sign-in policy; no email downgrade.
- Sensitive actions require current password and recent accepted factor when configured.
- Account security updates revoke older sessions and challenges.
- Release metadata and pinned package lock updated. Existing stack and stored password hashes preserved.

### Commit title

feat: add advanced authentication and device session management for v2.2

### Upgrade note

Retain APP_KEY and database; configure localhost or HTTPS before passkey enrollment. Do not downgrade an upgraded database to v2.1 because the old server cannot enforce strong factors.

### Scope

Full searchable audit log, risk alerts, admin RBAC, data export/deletion, durable mail queue, production infrastructure and independent security assessment remain future work.

## 2.1.0 — Account lifecycle & security foundation

### Added

- Email-first, verified registration and link inspection/completion.
- Verified-email password reset, profile updates, email change, password change.
- Single-use independent recovery key for email-OTP accounts; re-authentication and session revocation.
- Account settings, mobile-friendly account overview and recovery cues.
- Account-link collection and tests for expiry, replay, compatibility, security boundaries and session invalidation.

### Changed

- Registration API now accepts email only; password is set after an email link.
- Existing v2.0 accounts remain compatible. Legacy unverified accounts can verify from Settings.
- Email sign-in enrollment now records email ownership. Credential updates invalidate all older sessions.
- Release metadata bumped to 2.1.0; dependencies and lockfile versions are otherwise preserved.

### Commit title

feat: complete verified account lifecycle and secure recovery for v2.1

### Scope

TOTP, passkeys, device sessions, full audit log, admin RBAC, account deletion/export and production infrastructure remain future milestones.
