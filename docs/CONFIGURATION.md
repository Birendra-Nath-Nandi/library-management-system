# Configuration

Every setting is an environment variable. All of them are optional on a developer machine; a production deployment needs at least a database URL, a session secret and one librarian account.

Copy `.env.example` to `.env.local` for local overrides. Next.js loads `.env.local` automatically.

Related: [SETUP.md](SETUP.md), [DEPLOYMENT.md](DEPLOYMENT.md), [SECURITY.md](SECURITY.md).

---

## 1. Variable reference

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | Production | empty → PGlite | PostgreSQL connection string. When set, `pg` is used; when empty, PGlite opens `PGLITE_DIR`. |
| `DATABASE_POOL_MAX` | No | `5` | Maximum `pg` pool connections. Raise carefully for small Postgres plans. |
| `PGLITE_DIR` | No | `.data/pglite` | Folder for the embedded database. `memory` keeps it in RAM (tests). |
| `AUTH_SECRET` | Production | generated file | JWT signing key, at least 16 characters. With no value, a random secret is written once to `.data/auth-secret`. |
| `DEMO_MODE` | No | `true` | `true` seeds demo data, shows one-click logins and allows demo reset/top-up. `false` starts an empty production database. |
| `ADMIN_EMAIL` | When `DEMO_MODE=false` and the DB is empty | — | E-mail for the first librarian. |
| `ADMIN_PASSWORD` | When `DEMO_MODE=false` and the DB is empty | — | Password for that librarian, 8+ characters. |
| `ADMIN_NAME` | No | `Head Librarian` | Display name for the first librarian. |
| `APP_URL` | No | `http://localhost:3000` | Base URL used in e-mail unsubscribe links. Set it in production. |
| `DEMO_SEED_DAYS_AGO` | No | `0` | Test-only: generate the demo ending N days in the past (used by `verify-topup.ts`). |

Anything not listed here (for example `PORT` or `NODE_ENV`) is handled by Next.js and the platform.

---

## 2. Database

### Embedded PGlite

Leave `DATABASE_URL` empty.

```dotenv
DATABASE_URL=
PGLITE_DIR=.data/pglite
```

- Stores a real PostgreSQL database in the folder.
- Created and migrated on first start.
- Single process: do not run two servers against the same folder, and do not use it on serverless platforms.
- Delete the folder (or run `npm run db:reset`) to start over.

For an in-memory database (tests, throwaway runs):

```dotenv
PGLITE_DIR=memory
```

### Hosted PostgreSQL

```dotenv
DATABASE_URL=postgresql://user:password@host:5432/dbname?sslmode=require
DATABASE_POOL_MAX=5
```

Works with Neon, Supabase, Railway, Render, Amazon RDS, Azure Database for PostgreSQL and a local install. The app creates the schema automatically. Keep `sslmode=require` for hosted providers.

Notes:

- Serverless Postgres (Neon, Supabase pooler) may need a pooler connection string; use the one the provider labels for application/server connections.
- If the provider requires certificate verification, keep the standard `sslmode` the provider recommends.
- Migrations are guarded by an advisory lock, so a rolling deploy will not double-apply them.

---

## 3. Sessions and secrets

```dotenv
AUTH_SECRET=<at least 16 random characters>
```

Generate one:

```bash
openssl rand -base64 32
```

PowerShell without OpenSSL:

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

Behaviour:

- If `AUTH_SECRET` is set but shorter than 16 characters, the server refuses to start sessions.
- If it is unset, a random secret is generated once and stored in `.data/auth-secret` with owner-only permissions.
- The generated file is fine for one machine. It is **not** suitable for serverless or multiple instances, because each instance would generate a different secret. Set the variable in production.
- Changing the secret signs every existing session out.

The cookie is `lms_session`: `httpOnly`, `SameSite=Lax`, `Secure` on HTTPS, path `/`, 7-day expiry. See [SECURITY.md](SECURITY.md).

---

## 4. Demo mode versus production

### Demo mode (default)

```dotenv
DEMO_MODE=true
```

- Seeds the generated library on first start.
- Shows the **Librarian / Student / Faculty** one-click buttons on the login page.
- Enables **Reset demo data** and **Bring demo up to today**.
- Reads demo e-mails in the outbox instead of sending.
- Uses a cheap bcrypt cost for the generated credentials so start-up stays fast.

This is the mode for development, demonstrations and the final-year presentation.

### Production mode

```dotenv
DEMO_MODE=false
ADMIN_EMAIL=library@yourcollege.ac.in
ADMIN_PASSWORD=<strong password>
ADMIN_NAME=Head Librarian
APP_URL=https://library.yourcollege.ac.in
AUTH_SECRET=<long random string>
DATABASE_URL=postgresql://...
```

- On an empty database, creates exactly one librarian from the `ADMIN_*` values.
- No demo members, books or history.
- One-click demo logins and demo reset are disabled.
- Uses the normal bcrypt cost.
- Enrol members and import the catalog through the UI.

`ADMIN_*` values are only used when the `users` table is empty. Changing them later has no effect; use **Profile → Change password** instead.

---

## 5. URLs and e-mail

```dotenv
APP_URL=https://library.yourcollege.ac.in
```

`APP_URL` is used to build the unsubscribe link in outbox messages. If it is wrong, the link still works relative to wherever it is opened, but an absolute production URL is better.

E-mail delivery is not configured by an environment variable. Demo mode stores messages in the outbox. To send real mail, edit `queueEmails` in `server/extras.ts` and call your provider (SMTP, SES, Resend, SendGrid, Postmark, …). Keep the unsubscribe token.

---

## 6. Test-only settings

| Variable | Used by | Effect |
| --- | --- | --- |
| `PGLITE_DIR=memory` | all server tests | Keeps the database in RAM. |
| `DEMO_SEED_DAYS_AGO` | `verify-topup.ts` | Builds the demo ending N days ago so the top-up replay can be tested. |

Do not set these in production.

---

## 7. Files on disk

| Path | Created when | Purpose |
| --- | --- | --- |
| `.data/pglite/` | first start with no `DATABASE_URL` | Embedded PostgreSQL data. |
| `.data/auth-secret` | first start with no `AUTH_SECRET` | Generated JWT secret. |
| `.next/` | `npm run build` / `npm run dev` | Build output and cache. |
| `node_modules/` | `npm install` | Dependencies. |

`.data`, `.next`, `.env` and `.env.local` are git-ignored.

---

## 8. Platform examples

### Vercel

```dotenv
DATABASE_URL=postgresql://...        # required; PGlite cannot persist on Vercel
AUTH_SECRET=<generated>
DEMO_MODE=false
ADMIN_EMAIL=...
ADMIN_PASSWORD=...
ADMIN_NAME=Head Librarian
APP_URL=https://your-app.vercel.app
```

Do not rely on `.data` on Vercel; the filesystem is ephemeral and read-only outside `/tmp`.

### Railway / Render / Fly.io

Set the same variables in the dashboard. Attach a Postgres add-on and copy its internal connection string into `DATABASE_URL`. A persistent volume is only needed if you deliberately use PGlite (not recommended for multi-instance).

### Docker / VPS

Pass the variables with `--env-file`, Compose `environment:`, or your process manager. Mount a persistent volume for `.data` only if using PGlite.

---

## 9. Checking the effective configuration

The server logs one line at start-up:

```text
[database] ready (Postgres, production mode)
```

or

```text
[database] ready (PGlite, demo mode)
[demo] Added 2 open days: 18 books issued, 21 returned.
```

If a required value is missing, the process exits with a clear message before serving traffic.

Quick checks:

```bash
# Is the app reading my database?
DATABASE_URL=... npm run dev

# Type-check configuration-related code
npm run typecheck
```

---

## 10. Configuration checklist

Before going live:

- [ ] `DATABASE_URL` points at a backed-up Postgres.
- [ ] `AUTH_SECRET` is a long random value, set in the host (not the repo).
- [ ] `DEMO_MODE=false`.
- [ ] `ADMIN_EMAIL` / `ADMIN_PASSWORD` are real and strong.
- [ ] `APP_URL` is the public HTTPS URL.
- [ ] `.env.local` is not committed.
- [ ] Both staff passwords are changed after the first sign-in.
- [ ] E-mail delivery is integrated if notifications should leave the outbox.
