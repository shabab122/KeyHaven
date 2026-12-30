# Keyhaven v2.5.0 — Account Privacy & Data Management

A MERN (MongoDB, Express, React, Node.js) identity and account security project.
This is the fifth personal-development milestone after the course's v2.0.0. It preserves v2.4 administration/RBAC, v2.3 security activity, v2.2 advanced authentication and the verified account lifecycle.

**Release status:** local development/staging milestone. Not a claim of production security, certification or universal deployment readiness.

## What's new in v2.5

- **Privacy & data page** at `/privacy`: persist a dashboard-only preference to hide your email address. This is a display choice, not access control; the address is still available in Settings, exports, the authenticated account API and authorized account administration. Security auditing stays enabled.
- **Personal data export:** download JSON containing an allowlisted profile, preferences, factor configuration (not secrets), active sessions and retained account activity. Every query is scoped to the authenticated owner. The export includes at most 500 current-version active sessions and 5,000 newest unexpired audit events, with explicit truncation flags. It does not include credential material, internal account/session identifiers, expired records, other accounts or central administrative history. Store the export securely; it is not encrypted.
- **Protected self-deletion:** ordinary users enter their current password and the exact phrase `DELETE MY ACCOUNT`. Export and deletion both require a sign-in within five minutes using password (when no MFA), email code (legacy MFA), or authenticator/passkey (strong MFA). Backup-code sessions cannot authorize these operations. Administrators and auditors must first be demoted through the existing authorized role management flow.
- **Durable cleanup:** a conditional account update disables sign-in and increments the security version immediately. Existing sessions and pending account credentials become unusable. A background worker claims pending deletion jobs starting after 60 seconds, polls every 30 seconds while the server is running, and retries after a two-minute lease expires if cleanup is interrupted. It removes owner-linked sessions, email/security challenges, account links, personal audit events and the user record (last); redacts matching actor/target references in retained administrative history and matching actor references on other account records. The admin UI shows deletion-pending accounts and provides no restore action. The initiating response is 202 Accepted, not a claim that physical deletion has completed.
- **Audit alerts:** export produces a warning-level account event; a display preference update produces an informational event.

### Privacy API

| Method and path | Function |
| --- | --- |
| POST /api/privacy/preferences | Strict boolean `maskEmail`; current account only |
| POST /api/privacy/export | Current password and fresh eligible session; JSON attachment |
| POST /api/privacy/delete | Current password, fresh eligible session, exact confirmation; 202 Accepted |

All three require server-authenticated identity, same-origin JSON writes and request rate limits. No client-supplied owner ID is accepted. No new npm dependency or manual data migration is required.

**Deletion limitations:** The worker is designed for the current local single-server architecture. It is retryable, not a distributed transaction: in-flight requests or jobs delayed beyond the grace interval can still leave temporary records; TTL policies clean expiring records. The worker requires a running server and reachable MongoDB. Administrative security history is retained for 90 days with account ID references redacted, but contextual metadata remains. Keyed rate-limit records expire normally. External backups, mailed messages, pre-existing downloads and external authenticator/passkey copies are outside this process. No legal privacy compliance, secure physical erasure, or production guarantee is claimed. Do not downgrade to V2.4 or older while deletion jobs exist; older code does not protect deletion-pending accounts from restoration.

### V2.5 smoke test (use a disposable account)

1. Sign in, open **Privacy**, enable Hide my email address, save, and return to Dashboard. Verify the email remains hidden after a new sign-in. Disable the option and confirm it returns.
2. Sign in again, open Privacy and download JSON using your current password. Check your profile and activity; there must be no passwords, hashes, secret keys, tokens or other accounts in the file. Verify a wrong password and a sign-in older than five minutes fail.
3. Sign in from two browsers with a disposable ordinary account. On one browser, download any information you want to keep before requesting deletion. Enter the exact confirmation and password. The other browser must lose API access, and a new sign-in must be denied.
4. Wait about 60–90 seconds with the server and MongoDB online; verify the pending account disappears from the staff directory and linked records are removed. If the server stops, restart it and allow the worker to resume. Verify unrelated accounts remain intact. **Never perform this test on a real account you want to keep.**
5. Verify staff accounts cannot self-delete and the admin UI cannot restore a deletion-pending account. Run the previous smoke tests to check regressions.

## Preserved from v2.4

- **Administration console:** protected /admin page with account overview, role/status filters and email-prefix search, paginated user directory, administrative actions, and a dedicated administration log.
- **Role-based access control (RBAC):** roles are evaluated by the server against a live database account and its session, never against browser-supplied role claims. Existing accounts without a role remain ordinary users; new accounts receive the user role at registration.
- **Account management:** administrators can promote eligible users to auditor, return auditors to user, suspend/restore non-administrator accounts, and invalidate their sessions. No web action can create an administrator, alter another administrator, delete an account, view its private sign-in history, reset its password, or bypass its MFA.
- **Strong staff authentication:** staff console access requires an active account with verified email, enrolled strong MFA and an authenticated TOTP or passkey session. Backup-code, password-only and email-code sessions can access their usual account functions but not the staff console. Administrative writes additionally require the actor's current password and a TOTP/passkey sign-in within five minutes. Session freshness is measured from sign-in, not from recent page interaction.
- **Revocation:** every administrative change increments the target account's security version. Existing sessions and version-bound account, email and MFA challenges become invalid even if older session rows are not immediately deleted. A suspended account cannot sign in or use password-reset links until restored; restoration does not revive old sessions or challenges.
- **Audit:** administrative changes create a dedicated central log event and a target-owned high-severity Activity alert. Central administration log stores action, opaque actor/target references, role/status before and after, timestamp and a 90-day expiry. The latest administrative action is also stored atomically on the account record. No credential material is returned by directory or log APIs.

### Permission matrix

| Permission                                                             | User | Auditor | Administrator               |
| ---------------------------------------------------------------------- | ---- | ------- | --------------------------- |
| Own account, MFA, sessions and activity                                | Yes  | Yes     | Yes                         |
| Administrative account counts                                          | No   | Yes     | Yes                         |
| Central administrative action history                                  | No   | Yes     | Yes                         |
| User directory (name, email, role, status and verification indicators) | No   | No      | Yes                         |
| Change user/auditor roles                                              | No   | No      | Yes                         |
| Suspend/restore user or auditor                                        | No   | No      | Yes                         |
| Invalidate user/auditor sessions                                       | No   | No      | Yes                         |
| Grant/revoke administrator                                             | No   | No      | Local trusted operator only |
| Read another user's private security history or secrets                | No   | No      | No                          |

### First administrator (mandatory setup)

There is no default administrator, public admin registration, hardcoded admin password, environment variable auto-promotion or HTTP endpoint for granting admin. The local operator needs trusted access to the private project directory and configured MongoDB.

1. Start the upgraded app with the existing private configuration, sign in to the account you want to use as administrator and verify its email if necessary.
2. Open **Security** and enroll an authenticator (TOTP) or passkey. Save the backup codes securely offline. This is a requirement for staff eligibility.
3. From the **project root**, in another trusted terminal, replace the example email with that exact registered email:

   ```bash
   npm run admin:role -- grant admin@example.com
   ```

   The command changes only that existing account's role and security version, invalidates its older sessions and records a local-operator audit action. It does not create an account or require its password on the command line. Do not run it with an unintended database configuration.

4. Sign in again using your password and fresh authenticator code, or a verified passkey. The Dashboard and navigation will expose **Admin**. Open /admin at your configured ORIGIN.
5. Use a different controlled account to test user management. To grant auditor access, first have that account verify its email and enroll its own authenticator/passkey, then use Make auditor.

To revoke an administrator (including the last one) from the trusted operator terminal, the following explicit command demotes the account to user and invalidates its existing sessions. **This removes administrator access and could leave no active administrator.** Provision another qualified account first if you need uninterrupted administrative access.

```bash
npm run admin:role -- revoke admin@example.com --confirm
```

If there is no administrator, a trusted operator can grant one to an eligible account again. Do not share the private database credentials, .env or operator terminal.

### Administration API

| API                     | Permission                               | Purpose                                                               |
| ----------------------- | ---------------------------------------- | --------------------------------------------------------------------- |
| GET /api/admin/overview | Auditor/admin                            | Total, active, suspended, auditor and admin counts                    |
| GET /api/admin/users    | Admin only                               | 25-row directory with email prefix (q), role, status and after cursor |
| GET /api/admin/activity | Auditor/admin                            | 25-row central action log; optional before cursor                     |
| POST /api/admin/account | Admin + recent strong sign-in + password | role.change, account.suspend, account.restore, sessions.revoke        |

The POST schema accepts target ID, expected account version, action, actor password and (for role.change only) user/auditor role. Target role/version are checked again in the database update. Writes preserve existing Origin/JSON/custom-header checks and are rate limited. Admin directory and central log reads are rate limited as well. Private account data and security logs remain owner-only on existing endpoints.

### Scope and failure modes

This is a staging-grade implementation. The central log and target-owned Activity alert are separate best-effort writes; a central log failure leaves the authoritative account change and latest-action snapshot committed. The snapshot is overwritten with the next administrative change and remains on the account until then (not TTL-deleted). The central log expires after 90 days. No immutable or external audit storage, approval workflow, external staff directory, granularity beyond these three roles, admin email notifications, or global security event feed is included. A database operator can change records and is trusted. The actor's authorization is checked again immediately before the target mutation, but standalone MongoDB operations on separate accounts are not a cross-document transaction; already-in-flight requests can race with revocation. No previously issued session with an old version will authenticate on a subsequent request. Search parameters may contain an email prefix; configure production access logs to avoid retaining private query data. Use a dedicated staging database and a separately authorized administrator account in production.

### V2.4 smoke test

1. Complete the first administrator setup, sign in with the authenticator or passkey and check the Admin panel. Try opening /admin and /api/admin/overview from an ordinary account; they must redirect/deny access.
2. In the administrator directory, search for a disposable user and suspend it after entering your current password. That user's existing sessions and password login must fail. Restore it, sign in again and verify the user sees the administrative warning in Activity.
3. Grant a qualified disposable account the auditor role and sign in again on that account. It can see overview and administration log but cannot see the user directory or make changes.
4. From the admin account, invalidate a disposable user session and check its second browser. Try a backup-code sign-in from the administrator account; the user's own dashboard should work but staff access must not.
5. Wait more than 5 minutes after the administrator's last strong sign-in (while the session is otherwise active), then attempt an administrative action. It must require fresh sign-in. Sign out and make a fresh TOTP/passkey sign-in before retrying.
6. Run npm test with a running isolated local MongoDB server. The test fixtures create and drop only randomly named test databases. Do not use a production instance as the test target.

## Preserved from v2.3

- **Security Activity:** authenticated account-specific event history with filter tabs, cursor pagination (25 records at a time), unread alerts, and 24-hour successful/failed sign-in counts. Use Activity in the navigation or open it from the dashboard, which shows a banner for unread security alerts.
- **Persistent audit events:** a new auditEvents collection records successful registration, completed sign-ins, incorrect password and eligible MFA verification attempts, explicit sign-out, sensitive account changes, and device session revocation.
- **Rule-based security intelligence:** a completed login with a previously unseen coarse browser/OS label creates a review alert when prior successful sign-ins exist in the retained history. Three observed password/MFA failures in ten minutes result in a review alert (one per fixed ten-minute bucket). Backup code sign-ins, password changes/resets, email changes, and advanced factor changes are high-severity alerts. The first successful sign-in establishes the baseline.
- **In-app alert acknowledgement:** mark one or all alerts read; this does not revoke a session or erase the underlying event.
- **Data minimization:** fixed event labels, internal owner ID, timestamp, expiry, coarse browser/OS classification, and allowlisted authentication method. No request bodies, raw IPs, full User-Agent strings, passwords, OTPs, backup codes, cookies, credential IDs or link tokens in this collection.

### Audit API and data policy

| API                          | Function                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------- |
| GET /api/activity?filter=all | Activity page and summary (also alerts, signins, changes; optional opaque before cursor) |
| POST /api/activity/read      | Mark an owned alert read with its id                                                     |
| POST /api/activity/read-all  | Mark all owned alerts read                                                               |

All three require a valid authenticated session. Writes inherit same-origin request protection. The authenticated account ID is used for every database query, not a client-supplied owner. Results exclude internal owner IDs and expiry. A TTL index expires audit records after 90 days; queries explicitly hide expired entries even before physical deletion. Existing six-event dashboard records are kept unchanged; they are not retrospectively copied to the new log.

**Limitations:** This is rule-based, not AI, malware detection, IP geolocation, or a unique-device fingerprint. Browser labels are client-reported and spoofable; two computers with the same label are indistinguishable. Simultaneous unfamiliar-device sign-ins can create multiple review alerts. Fixed buckets may create another repeated-attempt alert across a bucket boundary. Authentication rate limits remain independent. Events are best-effort and record writes are not transactional with authentication changes; an unavailable audit collection can cause missing entries. The database is not tamper-proof and administrators with database access can change records. Expiration, invalid input, blocked requests, unknown accounts, failed enrollment, unbound invalid factors, and all system/network events are not comprehensively logged. New alerts are in-app only; existing best-effort security email notices remain unchanged. Production centralized monitoring, external immutable storage, and alert email delivery are future work. The V2.4 staff central log records administrative actions only; it is distinct from private activity history.

### V2.3 smoke test

1. Sign in, open Activity and confirm a successful sign-in appears; refresh after a profile change.
2. In another test browser (different browser family or OS), sign in with your own account and check the unfamiliar-browser alert. A different browser profile with the same browser/OS label is not enough.
3. On a disposable account or staging database, submit three wrong passwords, then sign in correctly before triggering the existing five-attempt lockout. Confirm failed attempts and repeated-failure alert.
4. Filter Alerts, mark one read and then mark all read. Check that the events remain listed. Open Activity with a different test account; its history must not include the first account's events.
5. Open Devices to revoke an additional session, and check Activity. Run npm test against an isolated local MongoDB instance before deploying.

## Preserved from v2.2

- Authenticator app (TOTP): local setup QR/manual key, confirmation, encrypted secret storage, expiry, rate limiting and atomic time-step replay protection. Works with standard authenticator apps.
- WebAuthn passkeys: passwordless sign-in or a passkey after password verification. User verification is required. Manage up to eight registered credentials.
- Eight one-time, high-entropy backup codes, generated when the first strong method is enrolled. Use a code with your password, or with a verified password-reset email link. Store codes offline; rotation replaces the whole set.
- No email-code or password-only downgrade while a strong method is enabled. At least one strong method must remain; add another before removing your last one.
- Devices & sessions: browser-reported device labels, current-session indicator, last activity, individual and bulk revocation. The server enforces 15-minute inactivity and 30-minute absolute expiry.
- Responsive Security and Devices pages, improved sign-in choices and contextual dashboard status; additional authentication regression tests.

## Preserved from v2.1

- Email-first registration: request a link, prove inbox ownership, then choose name and password. No unverified new user record or attacker-chosen password is stored.
- Forgot/reset password using single-use, 15-minute account links. Reset doesn't automatically sign you in.
- Account settings: edit display name, verify legacy email, confirm a new email address in the initiating signed-in browser, change password.
- An independent one-time recovery key for accounts with email sign-in verification on. Generate/rotate it with the current password and a recent email-code sign-in; save it offline. Password reset then requires BOTH the inbox link and that key.
- Credential changes revoke old sessions and invalidate version-bound challenges. Security notification emails are best effort.
- Responsive account dashboard, verified-email status, recovery reminders, settings navigation and consistent form/error states.
- Additional API integration tests, including replay, expiry, legacy compatibility, recovery requirements and race conditions.

## Requirements

- Linux, Node.js 24 LTS (minimum 22.14), npm, MongoDB Community Server 7.0+.
- A running MongoDB instance on loopback for local testing.
- An eligible Gmail account with an app password or a compatible configured SMTP server. New registration requires working email delivery. No OTP/link display or development bypass is provided.
- Internet for npm installation and outbound SMTP.

### First-time local setup

1. Extract the archive into its own folder. Preserve the original course project.
2. Run `npm ci --include=dev` and `npm run setup`. Setup creates a private .env with a random application key and never overwrites one.
3. Configure these **in your private .env**, not in this README:

   - SMTP_USER: your sender address; SMTP_PASS: app password.
   - SMTP_HOST=smtp.gmail.com; SMTP_PORT=465 (TLS).
   - MONGODB_URI=mongodb://127.0.0.1:27017/keyhaven_final
   - ORIGIN=http://127.0.0.1:4000; PORT=4000
   - PASSWORD_ALGORITHM=argon2id (recommended default; affects new/changed/reset passwords).
   - Leave APP_KEY stable and private.

   Gmail app passwords are created after enabling 2-Step Verification at https://myaccount.google.com/security and https://myaccount.google.com/apppasswords. Never use the normal Gmail password or paste any secret into a commit, screenshot or chat.

4. Start MongoDB. On a private lab machine with installed MongoDB but no system service, the optional `bash scripts/mongo-local.sh` starts a loopback-only database; do not start a second process on port 27017.
5. Run `npm run build`, then `npm start`, or use `bash run.sh` after configuring .env.
6. Open exactly the configured ORIGIN (default http://127.0.0.1:4000). Links use ORIGIN, so open emailed links **on the same laptop** for a loopback demo. A link opened on a different device would point to that device's loopback. Email change and legacy verification additionally require the original signed-in browser.

### Upgrade an existing v2.4 checkout (preserve history)

- Start a new branch (suggested: feature/v2.5-privacy-data) from main after merging v2.4. Overlay this archive's contents onto the repository root; do not nest the enclosing folder or overwrite .git. Review the diff, test locally, then commit and open a PR.
- Keep your private .env, APP_KEY and existing MONGODB_URI. Back up the database and .env separately first. No destructive migration is needed: new collections and indexes are initialized automatically. Existing account records and password hashes remain compatible.
- Refresh dependencies (npm ci --include=dev), rebuild (npm run build), restart. ZIP contains source only, not prebuilt assets or dependencies.
- **Do not roll back to V2.4 or older if deletion is pending, or v2.3 or older with suspended accounts:** older servers do not enforce suspension. Older versions also may not enforce later strong-factor policies. Roll forward with a fix instead. Restoring a pre-upgrade backup deliberately also discards newer security changes and account data.
- Existing unverified users can still log in and verify their email in Settings before enrolling strong methods. Existing email-code-only users retain their previous factor and independent recovery key behavior until they choose a stronger method.
- For a clean trial use a distinct private database name; never point a disposable test at live data.
- Never commit .env, APP_KEY, database dumps, recovery keys/codes, TOTP secrets, authenticators' exports or cookies.

### Local passkey setup (important)

For passkeys, use a secure HTTPS domain in a real deployment, or the browser's trusted localhost context for local development. The existing 127.0.0.1 default still works for password/email/TOTP flows but passkeys are disabled there by this implementation.

Before enrolling a passkey locally, change **only ORIGIN** in your private .env to `http://localhost:4000` (adjust the port as needed), restart, and open the matching address in the browser. Keep APP_KEY and MONGODB_URI unchanged. Cookies from the old hostname are not shared, so sign in again; earlier email links may point at the old origin. Passkeys are bound to their relying-party domain, so enroll new passkeys when moving from localhost to a real domain. The operating system or browser needs a supported authenticator and user verification (PIN, biometric or another supported mechanism). The server never receives your biometric data.

## User flow / smoke-test checklist

1. Open Register, enter an inbox you control. Check the email, open the link, choose full name and passphrase; confirm it. Try reopening the same link after creating the account; it must fail.
2. Sign in. Dashboard shows a verified address and current session. In Settings, edit the name and confirm the change persists.
3. Change password from Settings (enter current password); confirm you're signed out, the old password fails and the new one works.
4. Sign out; choose Forgot password, open the email link; set a new passphrase. Confirm no automatic sign-in and old sessions are invalid.
5. From Settings, request a change to a second controlled email address. Open that link in the same signed-in browser and confirm; then sign in using the new email. Old email receives a best-effort security notice. The old address no longer signs in.
6. Enable email sign-in verification from Dashboard. Confirm the code. Sign out and sign in again; a correct password alone must not open the protected dashboard.
7. Within five minutes after the email-code sign-in, open Settings, generate an independent recovery key, and save it securely offline. This action signs you out. Reset with a new inbox link and key; the key is consumed, and future logins still require the email code. Generate a fresh backup key after reauthentication.
8. Run Compare hashes. It measures bcrypt, Argon2id and scrypt on a fixed public sample; no real user password is accepted. Results depend on your machine.
9. Verify errors, expiration, wrong credentials, resend/cooldown and layout on narrow and wide screens.

### v2.2 smoke-test checklist

1. Use a verified test account; go to Security. Set up an authenticator with the current password (if email OTP was enabled, sign in with it within the past five minutes). Scan the QR or manually enter the secret into your authenticator app, then confirm the six-digit code. Save the eight backup codes shown once before leaving the page. Enrollment signs out older sessions.
2. Sign in with password and a fresh authenticator code. A second use of a previously accepted time-step must fail; wait for the next code. Try one backup code in place of the OTP. It must be rejected on further uses.
3. On localhost or HTTPS, sign in with a recent verified factor, add a named passkey, confirm via your device, then sign in again using the passwordless passkey button. Test password followed by a passkey as well. Remove a passkey only after another strong method is enrolled.
4. Confirm email OTP is no longer offered as a fallback while strong methods exist. Use password reset with an inbox link and one backup code (or an existing independent recovery key). Confirm old sessions expire and the strong methods remain. Save backup codes offline; if you lose every strong method and backup credential, no insecure override is available.
5. Sign in on two independent browsers or profiles. On Devices, confirm both sessions appear; revoke the other one and verify that browser can no longer use protected pages. Repeat with individual revocation. Sign out others leaves your current session active.
6. Rotate backup codes with current password and a recent factor; keep the new set offline, discard the old set. Try an old code — it must fail. Check mobile layout.

## Security design and limits

- Passwords are hashed with Argon2id by default, with supported bcrypt/scrypt legacy verification. All algorithms enforce the existing 15-character minimum and 72 UTF-8-byte ceiling for compatibility with bcrypt. Passwords/OTP/link tokens/recovery keys are never persisted in plaintext. Each account link and recovery key is a cryptographically random 32-byte secret, stored only as a keyed digest. Link tokens live in URL fragments, then client memory; the browser clears the fragment. Do not forward links or store them in logs/screenshots.
- Registration and reset public requests return the same generic response irrespective of account existence; a bounded asynchronous in-process email queue avoids direct SMTP timing disclosure. A restart or SMTP outage can lose queued mail; the user must retry. There is no durable queue yet.
- Links expire after 15 minutes; one active link per account/purpose (registration by address), one-minute cooldown, rate limits by IP and address/account, atomic consumption. Version binding invalidates reset/change links when credentials change. Database TTL cleanup is eventual; queries enforce expiry immediately.
- Password changes, email changes and recovery-key generation require current password; when a sign-in factor is enabled, additionally require a recent session verified with an accepted factor (five minutes). Strong enrollment, replacement, removal and code rotation apply the same step-up policy. Email change also proves the new inbox and binds to the initiating session. Password reset does not remove email verification or the sign-in factor.
- Recovery key is shown once. It is independent of email, one-use on reset, and invalidated by replacement. Store it separately from the email account. Losing both password and key blocks reset when email sign-in verification is enabled. v2.2 backup codes are a separate mechanism; the legacy independent key remains valid for password recovery.
- Existing security controls remain: protected sessions (15 minutes idle, 30 minutes maximum), keyed session ID digest, HttpOnly/SameSite=Strict cookies and Secure on HTTPS, JSON+Origin+custom-header request checks, Helmet CSP, Zod validation, account/IP limits, and bounded password work. Current version is still one server process, with no distributed email queue, independent security audit, tamper-resistant centralized audit storage or production load test.
- Email sign-in verification is a limited second step, not phishing-resistant authentication. NIST SP 800-63B does not allow email as an out-of-band authentication authenticator in its assurance framework. Keep the current feature for compatibility; TOTP and passkeys now offer stronger choices. TOTP and backup codes can still be phished; WebAuthn passkeys are origin-bound. Email confirmation and recovery links serve different purposes.
- TOTP uses HMAC-SHA1 per the standard, six digits and a 30-second period, accepts a one-step clock tolerance, and rejects previously accepted time-steps. The secret is encrypted with AES-256-GCM using a key derived from APP_KEY and user-bound authenticated data. Keep server time synchronized. Database compromise alone does not reveal plaintext TOTP secrets; compromise of both database and APP_KEY changes this threat model.
- WebAuthn requires exact configured origin and relying-party ID, one-use server challenge, user presence and user verification. Only public credential material is stored. A passkey is associated with the account using the server-held credential and user handle. Session-bound enrollment and credential version checks prevent old challenges being used after security changes. Passkey support depends on browser/device; synced passkeys may be available on multiple devices.
- Backup codes are random 128-bit values stored only as keyed digests; consumption is atomic. Codes are never emailed. The returned plaintext is displayed only after initial enrollment or rotation. Reauthentication requires the current password and a recent accepted factor where configured.
- The session list shows up to 100 active sessions and browser-reported descriptors, not verified physical device identity or geographic location. Bulk revocation affects all other sessions.
- Never deploy the unauthenticated local MongoDB to a public network. For deployment use authenticated private MongoDB, HTTPS, proper proxy settings, managed secrets, durable mail jobs, monitoring, backups and an independent security review.
- SMTP acceptance is not inbox delivery. Gmail may delay, filter, throttle or reject messages. No genuine Gmail login was performed by the automated suite.

## Password lab

bcrypt cost 12; Argon2id m=19456 KiB/t=2/p=1; scrypt N=131072/r=8/p=1. Hash output includes random salt and parameters. Benchmarks warm each algorithm once and report the median of three hash and verify operations. Configured memory is not measured RAM consumption. Slower alone does not mean more secure. New or changed/reset passwords use PASSWORD_ALGORITHM; existing legacy hashes continue to verify without automatic migration in this release.

## Tests and validation

With a local MongoDB running, use `npm test`. Tests connect to loopback only and create isolated random kh_test_ databases, each removed after its test. They inject a fake mail sender and never read your real .env. Use `TEST_MONGO_PORT=27019 npm test` if testing a separate local instance on port 27019. See VALIDATION.md for actual checks and limitations.

## File map

- server/routes/lifecycle.js — registration, password recovery, profile, email change and recovery key endpoints.
- server/auth/account-links.js — token lifecycle, version/session binding, bounded public email queue.
- server/routes/account.js, email.js, comparison.js — existing login/OTP/lab routes.
- server/db/store.js — collections and indexes.
- client/src/pages/Access.jsx, Settings.jsx, Dashboard.jsx — account flow and dashboard.
- client/src/components/NewPassword.jsx — reusable password-confirmation/strength UI.
- server/routes/advanced.js — TOTP, recovery codes, passkey enrollment and sign-in.
- server/routes/sessions.js — device/session list and revocation.
- server/auth/totp.js, factor-policy.js, advanced-challenges.js — factor cryptography, policy and expiring challenges.
- client/src/pages/Security.jsx, Sessions.jsx; client/src/components/AdvancedSignIn.jsx — advanced authentication UI.
- tests/lifecycle.test.js and tests/advanced.test.js — lifecycle and advanced authentication integration coverage.
- .env.example — public configuration template only.

## Reference standards

- OWASP Multifactor Authentication: https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html
- SimpleWebAuthn: https://simplewebauthn.dev/docs/
- OWASP Authentication: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- OWASP Forgot Password: https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html
- OWASP Session Management: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- OWASP Password Storage: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- NIST SP 800-63B: https://pages.nist.gov/800-63-4/sp800-63b.html

This release is a development milestone rather than an independently certified product.
