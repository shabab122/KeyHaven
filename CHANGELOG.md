# Changelog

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
