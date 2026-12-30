# Keyhaven final

Built from the original `Keyhaven_MERN_Final.zip`, in a separate `keyhaven-final` directory.
Stack: React, Express, Node.js, MongoDB. Local demo address: http://127.0.0.1:4000.
Frontend/integration: Jubair. Backend/security: Shabab.

## What changed

- Email OTP enrollment and login using Nodemailer + Gmail SMTP. No authenticated session is issued until all required checks pass.
- bcrypt cost 12, Argon2id and scrypt; `PASSWORD_ALGORITHM` selects NEW account hashes. Existing bcrypt hash strings still verify without conversion.
- Protected comparison page measures the three algorithms on the machine running the server with a fixed public sample.
- Retained registration, password strength meter, server sessions, lockout, dashboard, logout and request protection.
- Removed the former app-code factor, QR enrollment, recovery codes, token login and password reset/change routes, UI, dependencies and old evidence/report files.

## Requirements

- Linux, Node.js 24 LTS (minimum supported Node 22.14), npm, MongoDB Community Server 7.0 or later.
- A private local computer and dummy account data. Do not expose this unauthenticated local database to a network.
- Internet access to install npm packages and to deliver email. The bundled UI assets do not use external CDNs.
- The login server and MongoDB run locally. SMTP goes to Gmail over TLS.

## Gmail app password

1. Open https://myaccount.google.com/security and turn on **2-Step Verification** for the sending Gmail account.
2. Open https://myaccount.google.com/apppasswords, sign in if asked, and create an app password named **Keyhaven**.
3. Copy the generated 16-character app password into `SMTP_PASS` in your PRIVATE local `.env`; use your Gmail address as `SMTP_USER`.
4. Do not use your normal Google password. Remove display spaces from the app password. Never send credentials in chat, screenshots, commits or archives.
5. If App passwords is unavailable, Google says some work/school accounts, security-key-only setups and Advanced Protection accounts may not offer it. Use an eligible personal Gmail account for this demo.

Google can revoke app passwords after your Google password changes. Gmail may block a new sign-in or enforce sending quotas. Check Google account security alerts if SMTP authentication fails.

Sources checked 29 December 2026:

- https://support.google.com/accounts/answer/185833
- https://nodemailer.com/usage/using-gmail/
- https://nodemailer.com/smtp/

## Exact Linux setup

Keep your existing project directory untouched. These commands assume the ZIP is in `~/Downloads` and that `~/Downloads/keyhaven-final` does not already exist. If it exists, extract the ZIP into another empty parent directory instead of overwriting it.

```bash
cd ~/Downloads
```

```bash
unzip keyhaven-final.zip
```

```bash
cd keyhaven-final
```

Check Node; expect version 24.x or a supported 22.x version:

```bash
node --version
```

Install the locked dependencies (including build tools):

```bash
npm ci --include=dev
```

Generate a fresh private application key. This never overwrites an existing `.env`:

```bash
npm run setup
```

Edit credentials locally:

```bash
nano .env
```

Leave the generated `APP_KEY` unchanged. Set `SMTP_USER` and `SMTP_PASS` locally. Keep `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `PASSWORD_ALGORITHM=argon2id`, and `MONGODB_URI=mongodb://127.0.0.1:27017/keyhaven_final` for the standard demo. In nano, save with Ctrl+O, Enter; exit with Ctrl+X.

```bash
chmod 600 .env
```

If MongoDB is installed as a system service, start it:

```bash
sudo systemctl start mongod
```

Check it; expect `active`:

```bash
systemctl is-active mongod
```

If it says `Unit mongod.service not found` but the `mongod` command is installed, open a second terminal in `keyhaven-final` and run the supplied local helper instead. Keep that terminal open. Do not run the helper if another MongoDB process already uses port 27017:

```bash
bash scripts/mongo-local.sh
```

If the helper says `Install MongoDB Community Server first`, use MongoDB's official guide for YOUR Ubuntu release: https://www.mongodb.com/docs/manual/tutorial/install-mongodb-on-ubuntu/ . Compass alone is not the database server.

Build:

```bash
npm run build
```

Start:

```bash
npm start
```

Expect `Keyhaven at http://127.0.0.1:4000 | session | MongoDB connected`.
Open exactly http://127.0.0.1:4000 in your browser. Do not switch to `localhost` while ORIGIN uses `127.0.0.1`.
Stop the HTTP server with Ctrl+C. Later starts can use `bash run.sh`, which checks dependencies, builds and starts this same app. Restart the server after editing `.env`.

## Verify the final version

1. Register with an email inbox you can access and a strong, unique TEST passphrase (15+ characters, maximum 72 UTF-8 bytes).
2. Sign in. Open **Set up email verification** → **Send confirmation code**.
3. Check the inbox/spam folder and enter the six-digit code. The dashboard must change from Off to On only after confirmation.
4. Sign out and sign in again. A correct password should take you to the email-code screen, with no dashboard access yet. Enter the new code; then the dashboard opens.
5. Test a wrong code and the 60-second resend cooldown. A resend cancels the previous code. Code expiry is five minutes. Five wrong attempts lock OTP checks for five minutes.
6. Open **Compare hashes** → **Run comparison**. Record the displayed date, runtime, settings and the three median hash/verify times for the final slides. Those are measurements from YOUR server/laptop. No laptop numbers are prefilled.
7. If using Compass, connect to `mongodb://127.0.0.1:27017`, then open `keyhaven_final`. Collections are `users`, `sessions`, `emailChallenges`, `limits`. Never display your `.env` during the demo.

Email is requested immediately, and the API waits for SMTP acceptance before reporting success. SMTP acceptance cannot guarantee inbox arrival time; Gmail, networking and spam filtering can delay mail. A delivery failure cannot bypass the second factor. No development bypass or code-display endpoint exists.

## Automated tests

With MongoDB running, open another terminal in the project directory:

```bash
npm test
```

Expect all tests to pass. The tests inject a fake mail sender; they NEVER contact Gmail and never read your `.env`. They create fresh random `kh_test_...` databases on loopback and remove only their own test databases. Your `keyhaven_final` database is untouched. For a MongoDB server on another local port, for example:

```bash
TEST_MONGO_PORT=27018 npm test
```

For a dependency check:

```bash
npm audit --omit=dev
```

See `VALIDATION.md` for what was actually run in the build environment and what still needs your laptop.

## Hash settings and compatibility

| Algorithm | Settings                              | Memory setting                                  | Encoded hash                                       |
| --------- | ------------------------------------- | ----------------------------------------------- | -------------------------------------------------- |
| bcrypt    | cost 12                               | No tunable memory cost                          | `$2b$12$...` (older `$2a$`/`$2b$` hashes accepted) |
| Argon2id  | m=19456 KiB, t=2, p=1; 32-byte output | 19 MiB                                          | `$argon2id$v=19$m=19456,t=2,p=1$...`               |
| scrypt    | N=131072, r=8, p=1; 32-byte output    | Approximately 128 MiB; Node API ceiling 160 MiB | `$scrypt$N=131072,r=8,p=1$<salt hex>$<hash hex>`   |

These settings meet the current minimum guidance checked at https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html on 29 December 2026. OWASP prefers Argon2id for new applications, with scrypt as a fallback; bcrypt is included for the teacher's comparison and legacy compatibility. Cost 12 exceeds OWASP's bcrypt minimum of 10.

Each password gets a cryptographically random salt: bcrypt generates its own; Argon2id and scrypt use 16 random bytes. Password hashes identify their algorithm and include the salt/settings. Verification dispatches from the stored prefix, not from `PASSWORD_ALGORITHM`. Changing that setting affects future registrations only; it does not convert existing users.

bcrypt verification rehashes with the stored salt and uses `timingSafeEqual` on the encoded result. scrypt also uses `timingSafeEqual`. Argon2 uses its library's constant-time verification. This concerns digest comparison, not a guarantee that all HTTP requests take identical time. Different algorithms and account states can have different total latency.

The app enforces the same 72-byte limit across all three algorithms to avoid silently truncating bcrypt inputs and to keep comparison conditions consistent. Argon2id/scrypt themselves can accept longer passwords. Old bcrypt users stored by the original project can still sign in when their original `users` records are present. This copy defaults to a NEW `keyhaven_final` database; it does not copy, erase or automatically migrate your old database or old factor enrollment. Do not point it at an old factor-enabled production database as a migration shortcut.

The fixed comparison sample is public and never submitted by the user. One unmeasured hash/verification pair warms up each algorithm; three subsequent pairs produce the displayed medians using `performance.now()`. Each hash has a fresh salt; its verification uses that same hash. Output shows the final sample hash, including salt and parameters. Results stay in the HTTP response/browser memory only. Memory settings are not measured RAM usage. Slower alone does not mean more secure; design, memory hardness, parameters, password strength and load matter.

## Security rules and practical limits

- The six-digit OTP uses `crypto.randomInt`, including leading zeros. MongoDB holds only its HMAC-SHA256 digest, bound to the account, purpose and challenge generation. `APP_KEY` derives separate lookup and OTP keys. Keep it stable and private; changing it invalidates existing sessions/challenges and restarts the keyed rate-limit namespace.
- One challenge per account/purpose; resend atomically replaces it. Five minutes validity, five wrong tries per code, plus an account-level five-failure/five-minute OTP lockout across replacement codes. A 60-second send cooldown and ten send attempts/account/hour reduce email abuse. Cooldown-rejected requests count toward that hourly cap.
- MongoDB atomically reserves attempts and consumes codes. A used code has its digest removed. TTL indexes eventually clean up records, but application queries enforce expiry immediately.
- OTP enrollment is tied to the current authenticated session. Confirmation changes the user's session version, revokes older sessions and issues a new session.
- Login sessions last 30 minutes. Only a keyed digest of the random session ID is stored server-side. The browser cookie is HttpOnly, SameSite=Strict and Secure on HTTPS. On local HTTP, Secure is intentionally off so the browser can use the cookie.
- State-changing requests require the exact Origin, a custom request header and JSON; cross-site requests are rejected. Helmet supplies CSP and other headers. Request JSON has an 8 KiB limit. User data is rendered as React text, not HTML.
- Password failures: five within ten minutes cause five minutes of lockout from the fifth failure. IP limits: register 6/minute, login 15/minute, OTP enable/resend 10/ten minutes, OTP verification 30/minute. MongoDB persists the counters. A lockout can also be abused to temporarily deny a legitimate user access.
- Comparison: authenticated, fixed sample, 2 requests/minute/account and IP, one active comparison per process. All password hash/verify work shares a two-operation cap to bound resource use. This minimal app assumes one Node server process; it is not a multi-server production deployment.
- Email OTP depends on inbox security and internet delivery. It can be phished and is weaker than an independently protected authenticator app in some threat models. If the inbox and this app share a compromised password, the two checks may not be independent. There is deliberately no fallback/recovery flow: losing inbox access can lock you out.
- No raw password, OTP, session cookie or SMTP credential is logged. The real OTP necessarily exists briefly in server memory and in the delivered email, but is not persisted as plaintext by this app.
- The new archive contains no `.env`, database contents, user credentials, bundled dependencies or old screenshots/reports. Keep backups of private `.env` and MongoDB separately. Use HTTPS and authenticated, private MongoDB before considering any real deployment; this deliverable is a local course demo.

## File map

- `server/index.js`, `config.js`, `app.js`, `http.js`: startup, environment, middleware, request/error handling.
- `server/db/store.js`: collections, indexes and small activity records.
- `server/auth/hashes.js`, `secrets.js`, `credentials.js`, `limits.js`, `mail.js`, `email-otp.js`: password hashing, random IDs, sessions, limits, SMTP and code lifecycle.
- `server/routes/account.js`, `email.js`, `comparison.js`: the three feature areas.
- `shared/password.js`: password policy shared by browser/server; the API always rechecks it.
- `client/src/main.jsx`, `api.js`, `style.css`: page selection, same-origin requests, styles.
- `client/src/components/`: small form, OTP, header and strength-meter components.
- `client/src/pages/`: registration/login, dashboard, enrollment and comparison.
- `scripts/`: safe first-time environment setup, asset build and optional local MongoDB start.
- `tests/`: isolated integration tests with fake mail, plus password algorithm tests.
- `client/index.html`, `client/public/mark.svg`, `run.sh`, package files and dotfiles: app shell, icon, launcher, locked dependencies and tooling.

The detailed offline Bangla walkthrough, final slides and short report are the next step after you confirm the project runs and collect the laptop comparison measurements.
