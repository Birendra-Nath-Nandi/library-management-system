# Testing

The project has four verification suites. They are plain TypeScript scripts run with `tsx`, not a test framework. Each prints `PASS`/`FAIL` per check and exits non-zero if anything fails, so they work in CI without extra configuration.

All four suites pass on the current codebase.

Related: [DEVELOPMENT.md](DEVELOPMENT.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE.md](DATABASE.md).

---

## 1. Commands

```bash
npm run typecheck                     # TypeScript, no emit
npm run lint                          # ESLint
npm run verify                        # domain/business rules (in memory)
npm run verify:server                 # real Postgres, auth, scoping, races
npx tsx scripts/verify-analytics.ts   # analytics cross-check
npx tsx scripts/verify-topup.ts       # demo replay
npm run build                         # production build
```

Recommended before every hand-off:

```bash
npm run typecheck && npm run lint && npm run verify && npm run verify:server
npx tsx scripts/verify-analytics.ts && npx tsx scripts/verify-topup.ts
npm run build
```

---

## 2. Suite 1 — domain rules (`npm run verify`)

Runs `scripts/verify.ts` entirely in memory against the generated demo library. No database, no browser, no network. Fast enough to run on every change.

### What it covers

**MAKAUT numbers**

- Roll number parsing for CSE, ECE, ME, CE, EE.
- Rejection of other college codes, unknown branches and wrong lengths.
- Registration numbers, regular and lateral.
- Agreement between roll and registration year.
- Builder/parser round trips.
- Semester calculation for regular, lateral, first-year, even-term and graduated students.
- Date-of-birth to password conversion (multiple input formats, invalid dates).

**Demo population**

- About 1,050 current students, under the 1,440 seat cap.
- Alumni and leavers exist; senior years are smaller.
- Every year has every branch.
- Every roll and registration number is valid and unique.
- Branch and semester agree with the number.
- No lateral entries in the first year.
- The demo student is 4th-year CSE.

**Catalog**

- 3,636 titles built from the syllabus.
- All five branches have papers in all eight semesters.
- Every course code exists.
- Filters: department + semester, course code, general collection, author/name search.

**Rules**

- A student with ₹50+ unpaid fines is blocked.
- A title with every copy out cannot be issued.
- Returning a copy promotes the next person in the queue.
- Overdue returns charge ₹2 per day; INR formatting.
- Adjust, collect and double-collect behaviour; waive.
- Settings validation rejects negative fees.
- Members cannot issue, process returns, renew someone else's loan, or review an unborrowed book.
- Renewal stops at the limit.
- Reserve for pickup, duplicate reservation rejection, cancellation.
- Wishlist toggle.
- Issuing a reserved book fulfils the hold.
- Duplicate ISBN rejected; books may omit ISBN.
- Deleting a title on loan is blocked.
- Issuing a specific copy by barcode; marking a copy lost lowers stock.
- Departmental titles cannot be issued.
- Enrolment: derived branch/semester, birth-date password, lateral starts in semester 3, duplicate/invalid numbers refused, faculty need e-mail.
- Bulk import enrols valid rows and reports invalid ones.
- Card lookup by member code.
- CSV parsing with quotes, commas, aliases; student and book templates.
- Book import adds new titles, skips duplicates and bad rows.

**Inventory**

- `auditInventory` returns zero discrepancies after every scenario, including the initial seed.

---

## 3. Suite 2 — server and security (`npm run verify:server`)

Runs `scripts/verify-server.ts` against a real PostgreSQL (in-memory PGlite) with the real migrations, repository and action pipeline.

### What it covers

**Database and seeding**

- All four migrations applied (`schema_migrations` count = 4).
- Every live user has credentials.
- The whole library loads; the seed is inventory-consistent.
- No plaintext passwords are stored (all hashes start with `$2`).

**Authentication**

- Librarian signs in with e-mail, tolerant of case and surrounding spaces.
- Wrong password and unknown e-mail refused.
- Student signs in with roll number and birth date.
- Unknown roll number refused.
- Valid cookie accepted; tampered, garbage and missing cookies rejected.
- A stale `token_version` is rejected.

**Scoping**

- Librarian receives all live users, activity and roll numbers.
- Member receives the catalog but no other member's e-mail, phone, roll or registration number.
- Member sees only their own fines and notifications.
- Other members' loans and holds are anonymised (`anon-...`).
- Member receives an empty activity log.
- Signed-out callers receive no data.

**Authorization**

- Member cannot issue a loan, add a book, enrol a member, change settings or reset demo data.
- Unknown action returns 404; bad arguments return 400.
- Member cannot edit other members.
- Extra fields are stripped, so a member cannot escalate their role or change their member code.
- A review cannot be forged for another user.

**Persistence and circulation**

- Member reserves for pickup; the reservation is in the database.
- Librarian issues it; stock drops, the reservation is fulfilled, activity records the librarian and `card scanned`.
- A duplicate issue is refused and writes nothing.
- Inventory remains consistent.

**Concurrency**

- Two simultaneous reservations for one copy: exactly one wins.
- No over-reservation after the race.
- Direct SQL attempts to create a second active loan of the same title and negative stock are refused by database constraints.

**Enrolment and passwords**

- Librarian enrols a student; the temporary password is the birth date, stored hashed and flagged `must_change`.
- Duplicate and invalid roll numbers refused.
- New student signs in and must change the password.
- Wrong current password refused.
- Password change bumps the token version.
- Old password stops working; old sessions are signed out.

**Imports**

- Valid rows import; invalid rows are reported.
- The import reply contains no passwords.
- Imported students can sign in with their birth date.
- Members cannot import.

**Demo reset**

- Librarian reset restores the demo and the demo credentials.

**ISBN lookup** (with stubbed network)

- ISBN-10 and ISBN-13 checksums.
- Merged metadata from both sources.
- Missing fields are never invented.
- Fallback to one source.
- Unknown ISBN reported as not found.
- Retry of a flaky service.
- Clear offline error.
- Genre guessing.

**Assistant restrictions**

- Assistant signs in with the assistant role.
- Cannot waive fines, change rules or run rollover.
- Can check visitors in and out.
- Same person cannot be checked in twice.
- Students cannot use the reading-room desk.
- Room shows who is inside and 150 seats.

**Extras**

- Bad e-mail refused; opting in needs an address.
- Opt-in stores the preference.
- Students send book requests and see only their own.
- Students cannot answer requests; librarians can.
- The answer reaches the opted-in student's outbox with an unsubscribe link.
- Members who did not opt in get no e-mail.
- Unsubscribe token turns e-mail off; unknown token refused.
- Students cannot post notices; staff can.
- Rollover plan moves students up and graduates the final year.
- Running rollover again in the same term changes almost nothing.

---

## 4. Suite 3 — analytics (`npx tsx scripts/verify-analytics.ts`)

Generates the demo library and compares the report against direct counts.

Checks:

- All eight sections are present.
- Books issued, returned and visits equal direct counts.
- Fines charged equal the direct sum.
- Trend buckets add up to the total issued.
- Loans by kind, subject and branch reconcile.
- Branch, faculty and year filters narrow correctly.
- Longer periods use monthly buckets.
- A single day works.
- A period with no activity does not break.
- No `NaN` or `Infinity` anywhere in the report.
- Occupancy stays within the 150 seats.
- CSV export contains every section and escapes commas.

---

## 5. Suite 4 — demo top-up (`npx tsx scripts/verify-topup.ts`)

Starts the demo 45 days in the past, runs the top-up, and checks the replay:

- The demo starts about 45 days behind.
- Top-up succeeds and restores the clock afterwards.
- Adds a believable number of loans, returns and visits.
- Loans grow by the issued count; visits grow.
- Nothing is dated in the future.
- Old rows are untouched (fines only grow).
- Last activity is recent.
- No loans fall on closed days (Sundays).
- Inventory stays consistent; no member holds the same title twice; every open loan has a copy on loan.
- Running it again adds almost nothing.
- A gap over four months is refused with advice to reset.

---

## 6. Writing a test

All suites use the same tiny harness:

```ts
let fails = 0;
const t = (name: string, condition: boolean, detail?: unknown) => {
  if (!condition) fails++;
  console.log(condition ? "PASS" : "FAIL", name, condition ? "" : JSON.stringify(detail));
};
```

Rules:

- One assertion per user-visible behaviour.
- Pass the failing value as `detail` so a failure is diagnosable.
- Clean up state between scenarios (build a fresh engine or reset the database).
- Keep tests deterministic: fix clocks, seed values and network stubs.
- For server tests, set environment variables **before** importing the database modules:

  ```ts
  process.env.PGLITE_DIR = "memory";
  process.env.AUTH_SECRET = "test-secret-test-secret-123456";
  delete process.env.DATABASE_URL;
  ```

- Server tests call `runAction(session, name, args)`, not the HTTP route, so they do not need a running server.

---

## 7. Continuous integration

Example GitHub Actions workflow:

```yaml
name: ci
on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npm run typecheck
      - run: npm run lint
      - run: npm run verify
      - run: npm run verify:server
      - run: npx tsx scripts/verify-analytics.ts
      - run: npx tsx scripts/verify-topup.ts
      - run: npm run build
        env:
          AUTH_SECRET: ci-secret-ci-secret-123456
```

Notes:

- No external database is needed; the server suite uses in-memory PGlite.
- The build needs network access once for Google Fonts.
- If the build runs on a small runner, set `NODE_OPTIONS=--max-old-space-size=4096`.

---

## 8. Manual QA checklist

Automated tests do not cover layout, accessibility or real devices. Before a demonstration or release:

### Authentication

- [ ] Sign in as librarian, assistant, student and faculty.
- [ ] Wrong password shows a clear error.
- [ ] Eight wrong attempts trigger the rate-limit message.
- [ ] First-time student is forced to change the password.
- [ ] Sign out clears the session; Back does not reopen protected pages.

### Member flows

- [ ] Dashboard shows loans, due dates and fines.
- [ ] Catalog search and every filter work; empty results show an empty state.
- [ ] Reserve a free book, join a waitlist for a busy one, cancel both.
- [ ] Renew a loan; confirm the refusal when overdue or at the limit.
- [ ] Request a return; confirm the desk sees it.
- [ ] Digital card renders QR and barcode.
- [ ] Submit a review only for a borrowed title; toggle the wishlist.
- [ ] Update the reading goal and e-mail preference.
- [ ] Submit a book request; see it under Requests.

### Staff flows

- [ ] Enrol a student; the derived branch and semester are correct.
- [ ] Import students and books from CSV; bad rows are reported.
- [ ] Issue a reserved pickup by scanning the card.
- [ ] Issue a walk-in; blocked member sees the reason.
- [ ] Process a return; an overdue return creates the right fine.
- [ ] Collect a fine; receipt prints; waive (librarian) and adjust work; assistant is refused.
- [ ] Mark a copy lost/damaged/withdrawn; stock updates.
- [ ] Add a book by ISBN; missing fields stay empty.
- [ ] Print barcode labels.
- [ ] Check a visitor into the reading room; duplicate and full-room refusals.
- [ ] Post a notice; reply to a request; inspect the outbox.
- [ ] Run semester rollover preview and apply.
- [ ] Reset demo data and bring it up to today.

### Analytics

- [ ] Every section loads for 7, 30, 90 days and a custom range.
- [ ] Branch, year and member filters change the numbers.
- [ ] CSV and PDF exports open and contain the sections.
- [ ] A day with no activity does not break the page.

### Responsive and accessibility

- [ ] 375 px, 768 px and 1280 px widths, portrait and landscape.
- [ ] No horizontal scrolling outside tables.
- [ ] Light and dark themes.
- [ ] Keyboard-only: Tab order, dialogs trap focus, Esc closes, Enter submits.
- [ ] Screen reader labels on icon buttons and form controls.
- [ ] Reduced motion preference respected.
- [ ] Command palette opens with Ctrl/Cmd + K and navigates.

### Performance

- [ ] First load is under a few seconds on the demo.
- [ ] A mutation responds quickly; the patch updates the UI without a full reload.
- [ ] Two tabs stay reasonably in sync (polling + focus refresh).

---

## 9. What is not tested automatically

- Real camera scanning on a physical device.
- Real SMTP delivery.
- Hosted Postgres providers (the suite uses PGlite, which shares the SQL).
- Multi-instance rate limiting (the limiter is per process).
- Long-running production load.

These are documented as limits in [ARCHITECTURE.md](ARCHITECTURE.md#14-scaling-and-limits) and [SECURITY.md](SECURITY.md).
