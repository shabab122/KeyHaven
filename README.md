# Keyhaven: first project update (60%)

Secure Authentication System Using the MERN Stack  
CSE 4531, Computer Security, Section F, P11  
Jubair Ahmed Efty (0112330832): frontend and integration  
Shabab Ahmed (0112330860): backend and security

## Run on Linux

Use Node.js 22.14 or newer, npm and a running local MongoDB server.
From this keyhaven-60 folder, run these commands separately:

```bash
systemctl is-active mongod
```

If installed but inactive: `sudo systemctl start mongod`.
If your private lab machine has mongod but no service, use
`bash scripts/mongo-local.sh` in a second terminal. Do not start a second
database process if port 27017 is already in use. This helper has no database
login and binds only to loopback; use dummy data on a private machine.

```bash
bash run.sh session
```

This creates a private .env, runs npm ci when needed, builds React and starts
Express. npm ci recreates node_modules; keep your own work outside that folder.
First installation needs registry access. Open http://127.0.0.1:4000 exactly.
The database is keyhaven_60, separate from the original keyhaven database.
No pre-created accounts exist. Register a dummy .test account with a unique
passphrase. While it is signed in, use another terminal in this folder:

```bash
npm run proof -- demo@example.test
```

Expected: plaintextFieldPresent false, bcryptFormat true, cost 12.
This proof prints neither the password hash nor session ID.
Sign out, then Ctrl+C in the server terminal when finished.

## Included now

Registration, shared password validation and strength meter, bcrypt cost 12,
fixed 30-minute server sessions, protected dashboard and /api/me, logout,
IP throttling, temporary account lockout and strict request checks.
Local HTTP uses HttpOnly and SameSite=Strict cookies without Secure.
An HTTPS origin adds Secure and the __Host- cookie prefix.

## Remaining for the final update (40%)

TOTP and recovery codes, password reset key and password change, JWT mode,
automated and browser tests, security evaluation and final report.
Runtime code for these features is omitted. Dependency versions and the
lockfile remain unchanged as requested; unused dependencies remain installed.
The 60/40 split is presentation scope, not a measured line-count percentage.

## Keep private

Never share .env, .data, node_modules, passwords or cookie values.
The original full project is a separate unchanged copy. Do not copy its .env
or database into this prototype. This package contains no previous test evidence.
Read the accompanying verification record for checks performed in the preparation
environment; reproduce the live demo on both laptops before class.
