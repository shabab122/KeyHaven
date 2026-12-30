# Keyhaven v2.1.0 — Account Lifecycle & Security Foundation

A MERN (MongoDB, Express, React, Node.js) identity and account security project.
This release is the first personal-development milestone after the course's v2.0.0; it preserves the existing session login, email sign-in verification and password hashing lab.

**Release status:** local development/staging milestone. Not a claim of production security, certification or universal deployment readiness.

## What's new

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
6. Open exactly http://127.0.0.1:4000. Links use ORIGIN, so open emailed links **on the same laptop** for a loopback demo. A link opened on a different device would point to that device's loopback. Email change and legacy verification additionally require the original signed-in browser.

### Upgrade an existing v2.0 checkout (preserve history)

- Start a new branch (suggested: feature/v2.1-account-lifecycle) from the latest main.
- Overlay this archive's _contents_ onto the repository root; don't overwrite the .git directory or copy the enclosing folder inside the repository.
- No existing tracked source file is removed in 2.1. Review the diff. Commit, push, open a PR and merge once local smoke tests pass.
- **Keep the existing private .env, stable APP_KEY and MongoDB URI** to preserve existing sessions/hash lookup compatibility. Back up .env and the database separately before the upgrade. No database deletion or destructive migration is needed. A new accountLinks collection and indexes are initialized automatically.
- For a separate clean trial use an intentionally new dedicated DB name (e.g. keyhaven_v21_trial) and a private .env; do not point it at real data by accident.
- Refresh dependency installation/build; restart the server. Browser shell/JS is not bundled in the ZIP: build locally. Existing unverified users can still log in, then verify from Settings. Legacy email-code-enabled users are treated as email-verified because enrollment required an email proof in v2.0.
- Legacy users with no verified email cannot reset via email until they verify. Users with email sign-in verification enabled must generate the independent recovery key while they still have access. If they lose both password and key, no insecure recovery bypass exists.
- Never share .env, APP_KEY, .data, node_modules, recovery keys, password, link secrets or cookies.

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

## Security design and limits

- Passwords are hashed with Argon2id by default, with supported bcrypt/scrypt legacy verification. All algorithms enforce the existing 15-character minimum and 72 UTF-8-byte ceiling for compatibility with bcrypt. Passwords/OTP/link tokens/recovery keys are never persisted in plaintext. Each account link and recovery key is a cryptographically random 32-byte secret, stored only as a keyed digest. Link tokens live in URL fragments, then client memory; the browser clears the fragment. Do not forward links or store them in logs/screenshots.
- Registration and reset public requests return the same generic response irrespective of account existence; a bounded asynchronous in-process email queue avoids direct SMTP timing disclosure. A restart or SMTP outage can lose queued mail; the user must retry. There is no durable queue yet.
- Links expire after 15 minutes; one active link per account/purpose (registration by address), one-minute cooldown, rate limits by IP and address/account, atomic consumption. Version binding invalidates reset/change links when credentials change. Database TTL cleanup is eventual; queries enforce expiry immediately.
- Password changes, email changes and recovery-key generation require current password; when email sign-in verification is enabled, additionally require a recent email-OTP-authenticated session (five minutes). Email change also proves the new inbox and binds to the initiating session. Password reset does not remove email verification or the sign-in factor.
- Recovery key is shown once. It is independent of email, one-use on reset, and invalidated by replacement. Store it separately from the email account. Losing both password and key blocks reset when email sign-in verification is enabled. Recovery codes, TOTP and passkeys belong to v2.2.
- Existing security controls remain: protected sessions (30 minutes), keyed session ID digest, HttpOnly/SameSite=Strict cookies and Secure on HTTPS, JSON+Origin+custom-header request checks, Helmet CSP, Zod validation, account/IP limits, and bounded password work. Current version is still one server process, with no distributed email queue, independent security audit, admin console, full audit log or production load test.
- Email sign-in verification is a limited second step, not phishing-resistant authentication. NIST SP 800-63B does not allow email as an out-of-band authentication authenticator in its assurance framework. Keep the current feature for compatibility; TOTP/passkeys will offer stronger choices in v2.2. Email confirmation and recovery links serve different purposes.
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
- tests/lifecycle.test.js — new lifecycle integration coverage.
- .env.example — public configuration template only.

## Reference standards

- OWASP Authentication: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- OWASP Forgot Password: https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html
- OWASP Session Management: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- OWASP Password Storage: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- NIST SP 800-63B: https://pages.nist.gov/800-63-4/sp800-63b.html

This release is a development milestone rather than an independently certified product.
