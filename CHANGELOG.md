# Changelog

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
