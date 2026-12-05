# MIT Central Library — Library Management System

A full-stack library management system for **Mallabhum Institute of Technology (MIT), Bishnupur** (MAKAUT-affiliated). It replaces paper registers and spreadsheets with a catalog, a circulation desk, digital library cards, member self-service, analytics and configurable library rules.

The project is built as a final-year B.Tech submission and is also designed to run as a real college library system: the demo data is generated, but every transaction after start-up goes through the same rules and database a production deployment would use.

**Showcase:** <https://birendra-nath-nandi.github.io/library-management-system/> — a static overview of the project, its screens and architecture. The application itself runs locally or on a Node host; see [Quick start](#quick-start).

> **Project status — source-available until graded.** This project has not yet been submitted or graded. Copyright © 2026 Birendra Nath Nandi and Team. **All rights reserved.** You may view, study and fork the code with credit to the authors, but any reuse requires prior written permission. After grading it will be released under the **MIT License**. See [LICENSE](LICENSE) and [docs/LICENSING.md](docs/LICENSING.md).

---

## Table of contents

- [Highlights](#highlights)
- [Screens and roles](#screens-and-roles)
- [Technology stack](#technology-stack)
- [Quick start](#quick-start)
- [Demo accounts](#demo-accounts)
- [Commands](#commands)
- [Architecture at a glance](#architecture-at-a-glance)
- [Project structure](#project-structure)
- [Documentation](#documentation)
- [Data model and demo data](#data-model-and-demo-data)
- [Environment variables](#environment-variables)
- [Testing](#testing)
- [Known limits and production checklist](#known-limits-and-production-checklist)
- [Licence and attribution](#licence-and-attribution)

---

## Highlights

- **Catalog built from the real syllabus.** The catalogue is generated from MAKAUT learning-resource spreadsheets for CSE, ECE, EE, ME, CE and first year (`data/sheets/*.xlsx`), then linked to branches, semesters and paper codes.
- **Real Postgres, zero setup.** With no configuration the app runs [PGlite](https://pglite.dev/) — a real PostgreSQL compiled to WebAssembly — stored in `./.data/pglite`. Set `DATABASE_URL` to use Neon, Supabase, Railway, Render, RDS or any Postgres.
- **Server-owned rules.** Borrowing limits, due dates, renewals, holds, fines and permissions run on the server inside a database transaction. The browser never decides what is allowed.
- **Race-safe circulation.** A database-wide advisory lock plus unique partial indexes make it impossible for two desks to issue the same last copy at the same time.
- **Role-scoped data.** Librarians see everything. Members see the catalog and their own records; other members are anonymised on the wire.
- **Complete desk workflows.** Issue and return, reserve-for-pickup, waitlists, fines, receipts, barcode labels, reading-room check-in, semester rollover, book requests, notices and an e-mail outbox.
- **Analytics from the full database.** Eight report sections with date/branch/year/member filters and PDF or CSV export, computed from every historical row — not from the browser snapshot.
- **Accessible, responsive UI.** Desktop sidebar, mobile bottom navigation, command palette, light/dark/system themes, keyboard support and prepared PWA manifest.
- **Tested business rules.** Four verification suites cover the domain engine, a real Postgres backend with permissions and races, analytics cross-checks and demo top-up.

---

## Screens and roles

| Area | Members (students / faculty) | Librarian | Assistant librarian |
| --- | --- | --- | --- |
| Sign in | Roll number + password (students), e-mail + password (faculty/staff) | E-mail + password | E-mail + password |
| Dashboard | Loans, due dates, fines, reading goal | KPIs, circulation charts, items needing attention | Same dashboard |
| Catalog | Browse, filter by branch/semester/course, search, reserve, waitlist, wishlist, review | Browse and manage | Browse and manage |
| Book details | Availability, reviews, reserve / join waitlist / read-only | Same plus copy and shelf data | Same |
| My Shelf | Active loans, renew, return request, history, waitlist | — | — |
| Digital card | QR + Code 128 card for desk scanning | — | — |
| Profile | Change password, e-mail preferences, theme, reading goal | Profile and demo reset | Profile |
| Library info | Hours, rules, contacts, holidays, notices | Same | Same |
| Circulation desk | — | Issue, returns, fines, reading room | Issue, returns, fines (no waive/adjust), reading room |
| Books | — | Add/edit/delete, copies, CSV import, ISBN lookup, labels, export | Add/edit, copies, import, labels |
| Members | — | Enrol, import, edit, suspend/reactivate, reset password | Enrol, import, edit |
| Requests & notices | Submit book requests | Answer requests, post notices, read outbox | Answer requests, post notices, read outbox |
| Analytics | — | Full reports and exports | Full reports and exports |
| Rules & settings | — | Policies, fees, holidays, demo top-up, semester rollover | View only (protected changes refused) |

**Assistant restrictions** (enforced by the server): cannot waive or adjust fines, change library rules, run the semester rollover, or delete books. Day-to-day desk work is allowed.

**Faculty** use the member portal with staff borrowing limits (for example, 5 text books for 180 days).

---

## Technology stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js **14.2** (App Router, Route Handlers, server instrumentation) |
| Language | TypeScript **5.6** (strict) |
| UI | React **18.3**, Tailwind CSS **3.4**, ShadCN-style Radix primitives, Lucide icons |
| Client state | Zustand **5** |
| Forms & validation | React Hook Form **7** + Zod **3.25** |
| Tables / charts | TanStack Table **8**, Recharts **2** |
| Database | PostgreSQL via `pg` **8** or embedded PGlite **0.6** |
| Auth | `bcryptjs` + `jose` (HS256 JWT in an httpOnly cookie) |
| Documents | `jspdf` + `jspdf-autotable` (PDF), custom CSV exporters |
| Scanning / codes | `html5-qrcode` (camera), `qrcode.react` (QR), `jsbarcode` (Code 128) |
| Spreadsheet import | `read-excel-file` (syllabus rebuild), in-house CSV parser |
| Tooling | ESLint, PostCSS, Autoprefixer, `tsx` |

Full rationale and version policy: [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md).

---

## Quick start

**Prerequisites:** Node.js **20 LTS** (minimum 18.17), npm 9+ and about 1 GB of free disk space. No database installation is required for local development.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. On first start the server:

1. creates `.data/pglite` (a real Postgres database in a folder),
2. applies all schema migrations,
3. generates the demo library and hashes the demo passwords,
4. brings the demo data up to today.

The first build downloads the Spectral and Public Sans fonts, so it needs internet access once.

For a production-style run:

```bash
npm run build
npm run start
```

See [docs/SETUP.md](docs/SETUP.md) for the complete setup guide, configuration and troubleshooting.

---

## Demo accounts

| Role | Sign in with | Password |
| --- | --- | --- |
| Librarian — Ms. Archana Dey | `librarian@mitbishnupur.ac.in` | `admin123` |
| Assistant librarian — Ms. Puja Barik | `pbarik@mitbishnupur.ac.in` | `admin123` |
| Student — 4th year CSE | displayed on the login page; at the time of writing `15800123014` | birth date as `DDMMYYYY`; at the time of writing `14052003` |
| Faculty | use the one-click **Faculty** button | chosen automatically |

- Students sign in with their **university roll number**. Their first password is their **date of birth as DDMMYYYY** and they must change it at first sign-in.
- The demo student's roll number is computed from the current academic year, so the login page is the source of truth. The one-click **Librarian / Student / Faculty** buttons work whenever `DEMO_MODE` is not `false`.
- Demo mode is the default. Set `DEMO_MODE=false` for a real deployment: the database starts empty except for one librarian created from `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

What is real and what is generated is explained in [docs/DEMO_DATA.md](docs/DEMO_DATA.md).

---

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server at `http://localhost:3000` (hot reload) |
| `npm run build` | Production build |
| `npm run start` | Start the production build |
| `npm run preview` | `next build && next start` |
| `npm run lint` | ESLint via `next lint` |
| `npm run typecheck` | TypeScript with no emit; prints nothing when clean |
| `npm run verify` | Domain/business-rule suite, in memory |
| `npm run verify:server` | Auth, permissions, persistence and race tests against an in-memory Postgres |
| `npm run db:reset` | Delete the local PGlite database; the next start re-seeds it |
| `npm run syllabus` | Rebuild `data/syllabus.json` from `data/sheets/*.xlsx` |
| `npx tsx scripts/verify-analytics.ts` | Cross-check analytics against direct counts |
| `npx tsx scripts/verify-topup.ts` | Check the demo “bring up to today” replay |

All five test commands pass on the current codebase. See [docs/TESTING.md](docs/TESTING.md).

---

## Architecture at a glance

```mermaid
flowchart LR
  subgraph Browser
    UI[React pages and components]
    Z[Zustand store<br/>scoped snapshot + patch]
    UI --> Z
  end

  subgraph "Next.js server (Node runtime)"
    RH[Route handlers<br/>/api/*]
    AUTH[Auth + sessions<br/>bcrypt, JWT, scopes]
    ACT[Action registry<br/>Zod validation]
    SVC[withEngine<br/>transaction + advisory lock]
    ENG[Pure domain engine<br/>lib/engine/actions.ts]
    REPO[Snapshot repository<br/>loadState / saveDiff]
    ANA[Analytics + extras]
  end

  subgraph Data
    PG[(PostgreSQL<br/>hosted or PGlite)]
  end

  Z -- "POST /api/actions/:name" --> RH
  Z -- "GET /api/state" --> RH
  RH --> AUTH --> ACT --> SVC --> ENG
  SVC --> REPO --> PG
  RH --> ANA --> PG
  SVC -- "result + patch" --> Z
```

**The short version:** the browser holds a read-only, role-scoped copy of the library. Every change is an action request. The server validates it, locks the database, loads only the relevant window of rows, runs pure business rules, writes back only the rows that changed, and returns a patch the browser applies.

Detailed diagrams, request lifecycles and trade-offs: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Project structure

```text
app/
├── (auth)/login/                  Sign-in page
├── (app)/                         Authenticated shell + route guard
│   ├── dashboard, catalog, shelf, card, profile, library
│   └── admin/                     dashboard, circulation, books, members,
│                                  requests, analytics, settings
├── api/                           state, auth, actions, copies, analytics,
│                                  extras, isbn, unsubscribe
├── layout.tsx, page.tsx, globals.css
components/
├── ui/                            ShadCN-style primitives
├── layout/                        sidebar, top bar, mobile nav, palette
├── admin/, analytics/, auth/, catalog/, member/, profile/, library/, shared/
hooks/                             useLibrary, useAdmin, media query, sidebar
lib/
├── engine/                        pure business actions + copies/audit helpers
├── analytics/                     report computation and CSV export
├── rules.ts, policy.ts, schemas.ts, academics.ts, makaut.ts, import.ts ...
server/
├── db/                            client, migrations, snapshot repository
├── auth.ts, credentials.ts, http.ts, rate-limit.ts
├── actions.ts, run-action.ts, service.ts, scope.ts
├── analytics.ts, extras.ts, topup.ts, bootstrap.ts, isbn-lookup.ts
store/                             Zustand client store
data/                              demo generator, syllabus, sheets, sample CSV
scripts/                           verification and maintenance scripts
types/                             all domain types
docs/                              setup, architecture, API, database, guides
README.md                          project landing page
```

A file-by-file map with “where do I change X?” guidance is in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

---

## Documentation

| Document | Read it for |
| --- | --- |
| [docs/README.md](docs/README.md) | Index of every document and a reading order per audience |
| [docs/SETUP.md](docs/SETUP.md) | Step-by-step installation, first run, database choice, environment setup, troubleshooting |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, layers, request lifecycle, auth/scoping, concurrency, diagrams, design decisions |
| [docs/WORKFLOWS.md](docs/WORKFLOWS.md) | End-to-end business flows: enrolment, borrowing, returns, holds, fines, reading room, rollover, analytics |
| [docs/API.md](docs/API.md) | Every HTTP endpoint, action name, argument schema, response shape and permission |
| [docs/DATABASE.md](docs/DATABASE.md) | Schema, migrations, constraints, snapshot loading windows, backup and reset |
| [docs/CONFIGURATION.md](docs/CONFIGURATION.md) | Every environment variable, demo vs production behaviour, secrets |
| [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md) | Runtime and development dependencies, why each exists, version policy |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Project map, coding conventions, how to add an action/page/table, release checklist |
| [docs/TESTING.md](docs/TESTING.md) | Test suites, what they cover, how to run them, CI example, manual QA |
| [docs/SECURITY.md](docs/SECURITY.md) | Threat model, sessions, CSRF, authorisation, data scoping, hardening checklist |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Production deployment on Vercel/Railway/Render/VPS, Postgres, HTTPS, email, backups |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | Day-to-day instructions for members, librarians and assistants |
| [docs/PHASE_HISTORY.md](docs/PHASE_HISTORY.md) | How the project evolved from Phase 1 to Phase 8.7 |
| [docs/DEMO_DATA.md](docs/DEMO_DATA.md) | Which records are real and which are generated |
| [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) | Branch, commit, testing and review conventions |
| [docs/LICENSING.md](docs/LICENSING.md) | Current source-available terms and the planned MIT release after grading |

---

## Data model and demo data

The main entities are **users**, **books**, **copies** (physical barcoded items), **loans**, **reservations/holds**, **fines**, **reviews**, **wishlist**, **notifications**, **activity**, and **settings**. Supporting tables cover credentials, e-mail preferences, the outbox, book requests, notices and reading-room visits.

The demo library is deterministic (fixed random seed) and dated relative to “now”:

- about **1,050 current students** (746 regular + 304 lateral) plus alumni and leavers,
- **3,636 titles** built from the MAKAUT syllabus, with a barcode on every copy,
- **three years** of borrowing history, roughly 20,000+ loans, plus reservations, fines, visits, reviews and notifications,
- the two real library staff accounts and college details,
- a top-up job that replays missing days through the real rules (up to 125 days) whenever the server starts.

Full breakdown: [docs/DEMO_DATA.md](docs/DEMO_DATA.md). Schema details: [docs/DATABASE.md](docs/DATABASE.md).

---

## Environment variables

Every value is optional on a local machine. Copy `.env.example` to `.env.local` when you need to change something.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | empty (PGlite) | Hosted Postgres connection string |
| `DATABASE_POOL_MAX` | `5` | Postgres pool size |
| `PGLITE_DIR` | `.data/pglite` | PGlite storage folder; `memory` for tests |
| `AUTH_SECRET` | generated file | JWT signing secret, at least 16 characters |
| `DEMO_MODE` | `true` | Demo seed + one-click logins; set `false` in production |
| `ADMIN_EMAIL` | — | First librarian when production DB is empty |
| `ADMIN_PASSWORD` | — | First librarian password (8+ characters) |
| `ADMIN_NAME` | `Head Librarian` | Display name for that account |
| `APP_URL` | `http://localhost:3000` | Base URL used in e-mail unsubscribe links |
| `DEMO_SEED_DAYS_AGO` | `0` | Test-only: build the demo ending N days ago |

Details and production examples: [docs/CONFIGURATION.md](docs/CONFIGURATION.md).

---

## Testing

```bash
npm run typecheck        # TypeScript
npm run verify           # domain rules (in memory)
npm run verify:server    # real Postgres, auth, permissions, races
npx tsx scripts/verify-analytics.ts
npx tsx scripts/verify-topup.ts
npm run build            # production build check
```

Coverage includes MAKAUT number parsing, eligibility limits, fines, renewals, waitlist promotion, inventory audits, CSV import, authentication, session tampering, role scoping, privilege escalation, persistence, simultaneous reservations, database constraints, analytics totals, and the demo replay.

---

## Known limits and production checklist

- The sign-in rate limiter is **per server process**. Use a shared store if you run multiple instances.
- Due-soon alerts and expired holds are updated **lazily** when someone uses the app; no background scheduler is included.
- Every action loads a window of the library into memory. This is comfortable for a college library; very large deployments should move to query-based actions.
- Demo e-mails are written to an **outbox**, not sent. Integrate your mail provider in `queueEmails` in `server/extras.ts`.
- PGlite is single-process and not suitable for serverless/multi-instance hosting. Use `DATABASE_URL` in production.
- Camera scanning requires **HTTPS** (or `localhost`) and user permission.
- Before real use: set `DEMO_MODE=false`, a strong `AUTH_SECRET`, real `ADMIN_*` credentials, a hosted Postgres, HTTPS, and change both staff passwords.

Production steps: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Security checklist: [docs/SECURITY.md](docs/SECURITY.md).

---

## Licence and attribution

**Copyright © 2026 Birendra Nath Nandi and Team. All rights reserved.**

This project has **not yet been submitted or graded**. It is public so you can view, study and learn from it. You may clone or fork it for personal, non-commercial study, and quote short excerpts or screenshots in academic work, provided you credit **Birendra Nath Nandi and Team** and keep the copyright and licence notices intact.

Any other use or reuse — copying the code, design, schema or documentation into another project, modifying and publishing it, distributing it, hosting or deploying it, commercial use, or presenting it as your own work — requires **prior written permission** from the copyright holder. A fork does not grant that permission. The full terms are in [LICENSE](LICENSE).

After submission and grading, the project will be released as open source under the **MIT License**. The applicable licence text will replace `LICENSE` at that time; see [docs/LICENSING.md](docs/LICENSING.md) for the transition details.

This repository is a student project for Mallabhum Institute of Technology. College names, staff names, roll/registration formats and library rules are used for the project context; all student and catalogue records in the demo are generated. Third-party libraries retain their own licences (predominantly MIT/ISC/Apache-2.0).
