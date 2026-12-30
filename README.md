# Keyhaven

Keyhaven is a full-stack identity and account security application developed for a computer security course. It combines secure authentication, account recovery, session management, security monitoring, administrative access control, and personal data management in a responsive web interface.

## Features

- **Identity and authentication:** verified email registration, password login, email verification codes, authenticator apps (TOTP), WebAuthn passkeys, and single-use backup codes.
- **Account management:** profile updates, email changes, password changes, independent recovery keys, and protected password reset.
- **Session security:** server-side sessions, idle and absolute timeouts, device management, and session revocation.
- **Security monitoring:** account-scoped activity history, unfamiliar-browser and repeated-failure alerts, and alert acknowledgement.
- **Administration:** role-based access control for users, auditors, and administrators; account suspension, role management, and administrative audit history.
- **Privacy and data:** dashboard email-display preference, credential-free personal data export, and protected self-deletion.
- **Password hashing lab:** compare Argon2id, bcrypt, and scrypt using a fixed public sample, without collecting real passwords.

## Technology stack

| Layer    | Technology                                                    |
| -------- | ------------------------------------------------------------- |
| Frontend | React, JavaScript, CSS, Lucide icons, esbuild                 |
| Backend  | Node.js, Express, Zod                                         |
| Database | MongoDB                                                       |
| Security | Argon2id, bcrypt, scrypt, WebAuthn, TOTP, server-side cookies |
| Email    | Nodemailer and SMTP                                           |
| Testing  | Node.js test runner                                           |

## Getting started

### Prerequisites

- Node.js 22.14 or later (Node.js 24 LTS recommended) and npm
- MongoDB Community Server 7 or later, running locally
- An SMTP account for verification, registration, and recovery emails

### Setup

Run these commands from the project root:

```bash
npm ci --include=dev
npm run setup
```

The setup command creates a private `.env` file with a randomly generated application key. It preserves an existing file.

Configure the following settings in `.env`:

| Variable                  | Description                                                                |
| ------------------------- | -------------------------------------------------------------------------- |
| `APP_KEY`                 | Generated secret; keep it private and stable                               |
| `MONGODB_URI`             | Local database connection, e.g. `mongodb://127.0.0.1:27017/keyhaven_final` |
| `ORIGIN`                  | Exact browser address, e.g. `http://localhost:4000`                        |
| `PORT`                    | Local HTTP port, default `4000`                                            |
| `PASSWORD_ALGORITHM`      | `argon2id` (default), `bcrypt`, or `scrypt`                                |
| `SMTP_HOST` / `SMTP_PORT` | SMTP server and TLS port (465 or 587)                                      |
| `SMTP_USER` / `SMTP_PASS` | Sender address and SMTP credential                                         |

For Gmail, use an eligible account with an app password, not the normal account password. Keep credentials out of source control.

If MongoDB is installed but not running, the optional `bash scripts/mongo-local.sh` starts a local database on a private lab machine. Do not start a second process if MongoDB already occupies port 27017.

### Run

```bash
npm run build
npm start
```

Open the exact address configured in `ORIGIN`. For local passkeys, set it to `http://localhost:4000` and use that hostname consistently. Email links must be opened on the same computer when using loopback addresses.

On Linux, `bash run.sh` is an alternative that prepares the configuration, installs required dependencies when necessary, builds, and starts the app.

## Administration

There is no default administrator account. Register and verify an account, enroll an authenticator or passkey, and run the following from a trusted local terminal:

```bash
npm run admin:role -- grant admin@example.com
```

Replace the example address with the existing registered account. Sign in again using an authenticator or passkey to access the administration console. Auditors have read-only oversight; administrators can manage eligible non-administrator accounts. Granting an administrator requires local operator access.

## Project structure

```text
client/       React pages, shared UI components, and styles
server/       Express API, authentication, privacy, and database services
shared/       Shared password validation
scripts/      Local setup, build, database, and administration utilities
tests/        Automated security and application tests
```

## Testing

With an isolated local MongoDB instance running, execute:

```bash
npm test
```

Tests create isolated random test databases. An optional `TEST_MONGO_PORT` selects a different local database port. See [VALIDATION.md](VALIDATION.md) for the actual checks performed and environment limitations.

## Security and data handling

Sessions use HttpOnly, SameSite cookies and server-side verification. Passwords are hashed, sensitive factors are encrypted or represented by keyed digests, and account mutations enforce server-side authorization and request protection. Security activity and administrative logs have a 90-day retention policy.

Personal data exports omit credential material and other accounts; exports are bounded and should be stored privately. Account deletion is irreversible: it disables sign-in immediately and schedules permanent cleanup while the server is running. Redacted administrative history, expiring rate-limit records, external backups, and previously delivered messages or downloads may remain.

Keyhaven is intended for local educational use. Live deployment, infrastructure hardening, independent security assessment, and compliance certification are outside its scope. Use disposable accounts for destructive tests. Keep your private `.env`, application key, and database backups when updating the project; never commit secrets or database files.
