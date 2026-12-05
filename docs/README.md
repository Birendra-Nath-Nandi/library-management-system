# Documentation index

Start with the root [README](../README.md) for the overview and quick start. This folder holds the detailed guides.

---

## Suggested reading order

### If you are evaluating the project

1. [README](../README.md) — what it is, features, stack, demo accounts.
2. [ARCHITECTURE](ARCHITECTURE.md) — how it is designed and why.
3. [WORKFLOWS](WORKFLOWS.md) — what happens in each real task.
4. [DEMO_DATA](DEMO_DATA.md) — what is real and what is generated.

### If you are running it

1. [SETUP](SETUP.md) — install and first run.
2. [CONFIGURATION](CONFIGURATION.md) — every environment variable.
3. [DEPLOYMENT](DEPLOYMENT.md) — production hosting.
4. [USER_GUIDE](USER_GUIDE.md) — day-to-day use.

### If you are changing it

1. [DEVELOPMENT](DEVELOPMENT.md) — project map and recipes.
2. [DATABASE](DATABASE.md) — schema and migrations.
3. [API](API.md) — endpoints and actions.
4. [TESTING](TESTING.md) — suites and manual QA.
5. [SECURITY](SECURITY.md) — controls and hardening.
6. [DEPENDENCIES](DEPENDENCIES.md) — packages and version policy.
7. [CONTRIBUTING](CONTRIBUTING.md) — conventions and workflow.

---

## All documents

| Document | Contents |
| --- | --- |
| [README](../README.md) | Overview, highlights, screens, stack, quick start, demo accounts, scripts |
| [SETUP](SETUP.md) | Prerequisites, install, first run, database options, imports, scanning, troubleshooting |
| [ARCHITECTURE](ARCHITECTURE.md) | Goals, layers, request lifecycle, auth, scoping, data model, persistence, analytics, trade-offs |
| [WORKFLOWS](WORKFLOWS.md) | Sign-in, enrolment, catalog, borrowing, returns, fines, renewals, reading room, requests, rollover, demo, analytics |
| [API](API.md) | Every route, action, argument schema, response shape, status code and permission |
| [DATABASE](DATABASE.md) | Connection, migrations, tables, constraints, working window, backup, reset |
| [CONFIGURATION](CONFIGURATION.md) | Environment variables, demo vs production, secrets, files on disk |
| [DEPENDENCIES](DEPENDENCIES.md) | Runtime and dev packages, why each exists, upgrade policy |
| [DEVELOPMENT](DEVELOPMENT.md) | File map, conventions, recipes for actions/pages/columns/settings/CSV, debugging, release checklist |
| [TESTING](TESTING.md) | Four suites, coverage, how to run, CI example, manual QA |
| [SECURITY](SECURITY.md) | Threat model, sessions, CSRF, authorisation, scoping, secrets, hardening checklist |
| [DEPLOYMENT](DEPLOYMENT.md) | Vercel, Railway/Render/Fly, VPS, Docker, Postgres, HTTPS, backups, scaling, rollback |
| [USER_GUIDE](USER_GUIDE.md) | Instructions for members, librarian and assistant |
| [PHASE_HISTORY](PHASE_HISTORY.md) | How the project evolved phase by phase |
| [DEMO_DATA](DEMO_DATA.md) | Which demo records are real and which are generated |
| [CONTRIBUTING](CONTRIBUTING.md) | Branch, commit and review conventions |
| [LICENSE](../LICENSE) | Source-available terms: view and fork with credit; reuse needs permission; MIT after grading |
| [LICENSING](LICENSING.md) | What is allowed now, attribution and permission rules, and the transition to MIT after grading |

---

## Conventions used in these documents

- Paths are relative to the repository root unless stated otherwise.
- Commands assume a POSIX shell; PowerShell equivalents are given where they differ.
- “Librarian” means the account with `staffRole = librarian`; “staff” means any `role = admin` account (librarian or assistant).
- “Member” means a student, faculty or staff borrower (`role = member`).
- Default values (₹2/day, 3 loans, 3-day holds) come from `lib/constants.ts` and can be changed in **Rules & Settings**.

---

## Licence

This documentation and the code it describes are source-available until the project is submitted and graded.

**Copyright © 2026 Birendra Nath Nandi and Team. All rights reserved.** You may view, study and fork the project with credit to the authors. Any other use or reuse requires prior written permission. See the root [LICENSE](../LICENSE) for the full terms.

After submission and grading, the project will be released under the **MIT License**. See [LICENSING](LICENSING.md) for the transition steps.
