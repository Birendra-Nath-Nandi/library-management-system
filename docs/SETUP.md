# Setup guide

This guide takes a clean machine to a running copy of the MIT Central Library system. It covers local development, the embedded database, optional hosted Postgres, first-run behaviour, demo accounts and common problems.

For production deployment, continue with [DEPLOYMENT.md](DEPLOYMENT.md). For every environment variable, see [CONFIGURATION.md](CONFIGURATION.md).

---

## 1. What you need

| Requirement | Notes |
| --- | --- |
| **Node.js 20 LTS** | Minimum 18.17. Node 20 is recommended and matches `@types/node` 20. `node --version` should print `v20.x` or newer. |
| **npm 9+** | Ships with Node. `npm --version`. |
| **Internet access** | Needed for `npm install` and the first build, which downloads the Spectral and Public Sans fonts through `next/font/google`. |
| **Free disk space** | `node_modules` plus the generated PGlite database; roughly 1 GB is comfortable. |
| **A browser** | Chrome, Edge, Firefox or Safari. Camera card scanning needs HTTPS or `localhost`. |
| **Git (optional)** | The folder can be zipped, but version control is strongly recommended. |

No PostgreSQL installation, Docker container or external service is required for local development.

---

## 2. Quick start

```bash
# from the project root (the folder containing package.json)
npm install
npm run dev
```

Open <http://localhost:3000>. Sign in with a demo account (section 6) or use the one-click demo buttons.

The first start takes a little longer because it creates the database and generates the demo library.

---

## 3. Install dependencies

```bash
npm install
```

Use the supplied `package.json` and `package-lock.json` as they are.

> **Do not install packages by name without versions.** The project pins a compatible set: Next 14, React 18, Tailwind 3, Radix, Zod 3.25 and TypeScript 5.6. Installing newer majors (for example Zod 4 or the newest ShadCN CLI) breaks the build.

You do **not** need to run `create-next-app`, `npx shadcn init` or `npx shadcn add` for the included screens. The ShadCN-style components are already in `components/ui`, with `components.json` describing the style.

If you add a ShadCN component later, pin the CLI to a version that matches this stack:

```bash
npx shadcn@2.1.8 add <component>
```

The newest CLI defaults to a different component style and can overwrite existing files.

---

## 4. First run: what happens automatically

When the Next.js server starts, `instrumentation.ts` opens the database before serving requests:

1. **Open the database.** If `DATABASE_URL` is set, connect to that Postgres. Otherwise open PGlite at `.data/pglite` (creating the folder).
2. **Apply migrations.** `server/db/ddl.ts` contains ordered migrations recorded in `schema_migrations`. They run once, inside a transaction, guarded by an advisory lock so two server instances cannot both migrate.
3. **Bootstrap an empty database.**
   - In demo mode (default): generate the demo library, insert all rows and hash the demo passwords.
   - In production (`DEMO_MODE=false`): create one librarian from `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `ADMIN_NAME`.
4. **Top up the demo.** In demo mode, replay the days since the last recorded activity so the library is current. Gaps longer than 125 days are refused with advice to run `npm run db:reset`.
5. **Serve.** The server logs the database type and mode, for example:

   ```text
   [database] ready (PGlite, demo mode)
   [demo] Added 3 open days: 42 books issued, 51 returned.
   ```

If a required environment value is missing (for example production with no `ADMIN_PASSWORD`), the server exits with a clear message instead of failing later.

### Where the local data lives

| Path | Contents |
| --- | --- |
| `.data/pglite/` | The embedded Postgres database |
| `.data/auth-secret` | Auto-generated JWT secret when `AUTH_SECRET` is unset |

Both are ignored by Git. Deleting them resets local state.

---

## 5. Database options

### Option A — Embedded PGlite (default, recommended for development and demos)

Do nothing. `@electric-sql/pglite` runs a real PostgreSQL inside Node and stores its files in `.data/pglite`.

- No installation.
- Behaves like Postgres, including transactions, constraints and `jsonb`.
- Single process only: do not run two dev servers or a serverless deployment against the same folder.
- Back up by stopping the server and copying `.data/pglite`.

To keep the database in memory (used by tests):

```bash
PGLITE_DIR=memory npm run dev      # macOS/Linux
$env:PGLITE_DIR="memory"; npm run dev   # PowerShell
```

### Option B — Hosted or local PostgreSQL (recommended for production)

Create a database and put its connection string in `.env.local`:

```dotenv
DATABASE_URL=postgresql://user:password@host:5432/database?sslmode=require
```

Tested with Neon, Supabase, Railway, Render and standard PostgreSQL. The app creates its schema automatically on first start.

Optional pool size:

```dotenv
DATABASE_POOL_MAX=5
```

To move demo data into a hosted database, leave `DEMO_MODE=true` for the first start; the schema and demo library are created there. Switch to `DEMO_MODE=false` only when you want a clean production database. See [DEPLOYMENT.md](DEPLOYMENT.md).

---

## 6. Demo accounts

| Role | Sign in with | Password |
| --- | --- | --- |
| Librarian — Ms. Archana Dey | `librarian@mitbishnupur.ac.in` | `admin123` |
| Assistant librarian — Ms. Puja Barik | `pbarik@mitbishnupur.ac.in` | `admin123` |
| Student — 4th year CSE | shown on the login page; at the time of writing `15800123014` | birth date as `DDMMYYYY`; at the time of writing `14052003` |
| Faculty | use the one-click **Faculty** button | chosen automatically |

Notes:

- The demo student roll number is computed from the current academic year (`lib/constants.ts`), so always trust the value printed on the login page.
- Students sign in with their roll number; everyone else signs in with e-mail.
- A student's first password is their birth date as `DDMMYYYY` (for example 14 May 2003 → `14052003`) and must be changed at first sign-in.
- The one-click **Librarian / Student / Faculty** buttons only appear when demo mode is on.
- Passwords are stored as bcrypt hashes. Demo accounts use a deliberately cheap bcrypt cost so start-up stays fast; production accounts use the normal cost.

---

## 7. Environment configuration

Copy the example file:

```bash
cp .env.example .env.local        # macOS/Linux
Copy-Item .env.example .env.local # PowerShell
```

Every value is optional locally. The most important ones:

```dotenv
# Database: leave empty for PGlite, or paste a Postgres URL.
DATABASE_URL=

# Sessions: generate with `openssl rand -base64 32`.
AUTH_SECRET=

# true = demo data and one-click logins; false = production.
DEMO_MODE=true

# Only used when DEMO_MODE=false and the database is empty.
ADMIN_EMAIL=
ADMIN_PASSWORD=
ADMIN_NAME=Head Librarian
```

Full reference, including `APP_URL`, `DATABASE_POOL_MAX`, `PGLITE_DIR` and the test-only `DEMO_SEED_DAYS_AGO`: [CONFIGURATION.md](CONFIGURATION.md).

Generate a strong secret:

```bash
openssl rand -base64 32
```

On PowerShell without OpenSSL:

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

---

## 8. Everyday development commands

```bash
npm run dev          # start with hot reload
npm run typecheck    # TypeScript check, no output when clean
npm run lint         # ESLint
npm run verify       # domain rules in memory
npm run build        # production build
npm run start        # run the production build
npm run preview      # build and start in one step
```

Recommended inner loop:

```bash
npm run typecheck && npm run verify
npm run dev
```

Before handing in or deploying:

```bash
npm run typecheck
npm run lint
npm run verify
npm run verify:server
npx tsx scripts/verify-analytics.ts
npx tsx scripts/verify-topup.ts
npm run build
```

See [TESTING.md](TESTING.md) for what each suite covers.

---

## 9. Resetting and rebuilding data

### Reset the local demo database

```bash
npm run db:reset
npm run dev
```

`db:reset` deletes `.data/pglite`. The next start recreates the schema and seeds a fresh demo library.

To reset from inside the running app, sign in as the librarian and use **Profile → Reset demo data** (demo mode only).

### Bring the demo up to today

In demo mode the server does this on every start. You can also use **Rules & Settings → Demo data → Bring demo up to today**. The replay is limited to about four months; beyond that, reset.

### Rebuild the syllabus catalogue

The catalogue source is the set of workbooks in `data/sheets/`. To add a branch or update papers:

1. Drop the `.xlsx` file into `data/sheets/`. Each workbook needs an **All Learning Resources** sheet (or the first sheet is used) with the expected columns.
2. Run:

   ```bash
   npm run syllabus
   ```

3. This rewrites `data/syllabus.json` with courses and borrowable books.
4. Reset the database so the demo reflects the new catalogue:

   ```bash
   npm run db:reset
   ```

5. Run `npm run verify` to confirm the catalogue and course links are valid.

Web links, NPTEL entries, e-books, vendor manuals and other non-physical resources are skipped automatically. Books used by several papers are merged by title and first author.

---

## 10. Importing students and books from a spreadsheet

Use **Members → Import CSV** or **Books → Import CSV** as a librarian:

1. Download the template.
2. Fill it in and save as **CSV (Comma delimited)**.
3. Upload, review the preview, and import.
4. Rows with problems are listed and skipped; valid rows are imported.

Limits and formats:

- Up to **600 rows per file**. The UI sends them in batches (40 students or 100 books per request).
- **Students** require `roll_number`, `registration_number`, `name` and `date_of_birth` (`14/05/2003` or `2003-05-14`). Branch, admission year, lateral-entry status and current semester are derived from the roll and registration numbers.
- **Books** require only `title`. `courses` accepts paper codes separated by `;`, `,`, `|` or `/`. Missing copy counts and shelf locations get sensible defaults.
- A sample of 120 demo students is in `data/sample-students.csv`.

See [WORKFLOWS.md](WORKFLOWS.md#2-enrolling-a-member) for the full process, and `lib/import.ts` for column aliases.

---

## 11. Camera and card scanning

- Browsers only allow camera access on **HTTPS** or `localhost`.
- On first use the browser asks for permission.
- The desk can scan the QR code or Code 128 barcode on the printed/digital card.
- If the camera is unavailable or the card is damaged, a typed member ID / roll number can be used and is recorded as `manual_id` in the activity log.
- On a phone, open the site over HTTPS (or use `localhost` through port forwarding) and allow camera access.

---

## 12. Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `EADDRINUSE` on port 3000 | Another process is using the port. Stop it or run `npm run dev -- -p 3001`. |
| `[database] AUTH_SECRET is not set and no writable .data folder...` | The app cannot create `.data/auth-secret`. Create a writable `.data` folder or set `AUTH_SECRET`. |
| `DEMO_MODE is off and the database is empty...` | Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (8+ characters) for the first production librarian, or set `DEMO_MODE=true` for the demo. |
| PGlite errors about the database being locked | Two servers are using the same `.data/pglite`. Stop the other process, or use `DATABASE_URL` for a shared database. |
| Demo data looks stale | It should top up on start. Check the log; if the gap exceeds 125 days, run `npm run db:reset`. |
| Fonts fail to download during build | The first build needs internet for `next/font/google`. Connect and rebuild; later builds use the cache. |
| `Module not found` after pulling changes | Run `npm install` again — the change may add packages. |
| Type errors after installing a package by name | A newer major was pulled in. Restore the pinned versions with `npm install` from the supplied lock file. |
| Login says “Too many attempts” | Eight wrong attempts from one address and identifier lock sign-in for ten minutes. Wait, or restart the server to clear the in-memory limiter in development. |
| Camera does not open | Use HTTPS or localhost, allow camera permission, and close other apps using the camera. |
| Changes do not appear for another user | The browser polls every minute and on tab focus. Refresh the page to force a fresh snapshot. |
| `next build` runs out of memory on a small machine | Close other Node processes; the build compiles all routes. Node 20 with at least 2 GB free is recommended. |

For deeper issues, check the terminal running `npm run dev`; server errors are logged with an action name prefix such as `[action:issueLoan]`.

---

## 13. Verify the installation

A healthy checkout should produce:

```text
npm run typecheck      -> no output
npm run verify         -> ALL PASSED
npm run verify:server  -> ALL PASSED
npm run build          -> Compiled successfully
```

Then open <http://localhost:3000>, sign in as the librarian, and check:

- Dashboard shows non-zero titles, loans and members.
- Catalog shows books and filters by branch/semester.
- Circulation → Issue shows reserved pickups.
- Analytics loads and exports CSV.
- Sign out, sign in as the demo student, and confirm the dashboard, shelf and digital card load.

---

## 14. Next steps

- **Understand the design:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **Learn the business flows:** [WORKFLOWS.md](WORKFLOWS.md)
- **Change or extend the code:** [DEVELOPMENT.md](DEVELOPMENT.md)
- **Go live:** [DEPLOYMENT.md](DEPLOYMENT.md)
- **Review security:** [SECURITY.md](SECURITY.md)
