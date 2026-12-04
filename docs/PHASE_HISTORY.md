# Phase history

This page records how the project was built, phase by phase. It is kept for the final-year report and for anyone reading the commit history. For current setup instructions use [SETUP.md](SETUP.md); for current architecture use [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Phase 1–2 — Foundation, authentication and application shell

The project started from `create-next-app@14`:

```bash
npx create-next-app@14 library-management-system \
  --typescript --tailwind --eslint --app --no-src-dir --import-alias "@/*"
```

Phase 1 established the domain types (`types/library.ts`), seed data, rules, schemas, the Zustand store and the ShadCN component set. Phase 2 added the authenticated application shell.

Delivered:

- **Desktop (768px and up):** collapsible left sidebar with remembered state, sticky top bar.
- **Mobile (below 768px):** fixed bottom tab bar and a slide-over menu with every destination.
- **Ctrl/Cmd + K palette:** jumps to pages, actions, any book and (for librarians) any member.
- **Light, dark and system themes.**
- **Demo role switcher** in the top bar.
- **Route guard:** signed-out visitors go to `/login`; members cannot open `/admin/*`.
- **Notifications** bell with unread count.
- **Sign-in** and profile pages; first password change.
- **PWA basics:** manifest, icons, theme colour, mobile viewport. No service worker.

At this stage dashboard, catalog, shelf, card and admin screens showed “arrives in Phase 3/4” empty states.

---

## Phase 3–4 — Member and librarian portals

Phase 3 delivered the member experience:

- **Dashboard:** active loans, due dates, reading goal, fines, recommendations.
- **Catalog:** search and filters by branch, semester, course, genre, material, subject, availability, year and rating.
- **Book details:** reserve for pickup, join a waitlist, read-only items, reviews and wishlist.
- **My Shelf:** active loans, renewals, return requests, history, waitlist.
- **Digital card:** QR code and Code 128 barcode.

Phase 4 delivered the librarian portal:

- **Dashboard:** live counts, circulation by month, demand by department, items needing attention.
- **Circulation desk:** hand over reserved books, issue to walk-ins, receive returns, collect/adjust/waive fines.
- **Books:** add, edit, delete in bulk, export CSV, link books to courses.
- **Members:** search, filter by department, edit, suspend/reactivate.
- **Rules & settings:** loan period, limits, pickup window and late fee (default ₹2/day).

---

## Phase 5 — Enrolment and card scanning

- Removed public sign-up. A librarian enrols each student under **Members → Enrol student**, which creates the library card and a one-time password.
- Students change the password on first sign-in.
- Desk staff scan the QR code or Code 128 barcode on the printed/digital card before issuing a book. A typed member ID is available for damaged cards and recorded as such in the activity log.
- Camera access requires HTTPS or localhost.

---

## Phase 6 — Real backend

The browser stopped holding rules or data. Everything goes through the server.

- **Database:** Postgres. With no setup it uses PGlite in `.data/pglite`; set `DATABASE_URL` for hosted Postgres. Tables are created automatically (`server/db/ddl.ts`).
- **Sign-in:** bcrypt hashes, signed httpOnly cookie for 7 days. Changing a password signs other sessions out. Eight wrong attempts from one address and identifier locks sign-in for ten minutes.
- **Role scoping:** librarians get everything; members get the catalog and their own records, with other members reduced to anonymous ids (`server/scope.ts`).
- **First sign-in:** an enrolled student must choose a new password.
- **API:** `GET /api/state`, `POST /api/auth/login | logout | demo`, `POST /api/actions/<name>`. Inputs validated with Zod; rules run inside one database transaction with a lock.

Commands introduced:

```bash
npm run dev
npm run verify
npm run verify:server
npm run db:reset
```

---

## Phase 8.4 — Analytics

Open **Analytics** below Members as the librarian. Choose a period, branch, year or member group; every section exports to PDF or CSV. Numbers come from the full database, not the browser cache. Verified by `scripts/verify-analytics.ts`.

---

## Phase 8.5 — Operational features

- **Demo stays current.** *Rules & Settings → Demo data → Bring demo up to today* replays the days since the last activity (up to about 4 months). It also runs at server start. For a longer gap run `npm run db:reset`.
- **Faculty demo.** The login page and account switcher gained a Faculty entry: a CSE lecturer with borrowing history.
- **Optional e-mail notifications.** Members opt in once; every e-mail has an unsubscribe link. In demo mode messages stay in the outbox.
- **Library info**, notices and book requests.
- **Reading room** tab on the circulation desk (150 seats).
- **Fine receipts** and **barcode labels**.
- **Semester rollover** in Rules & Settings (run each January and July).
- **Assistant librarian** can work the desk but cannot waive/change fines, change rules, roll semesters over or delete books.

Checks: `npx tsx scripts/verify.ts`, `verify-server.ts`, `verify-analytics.ts`, `verify-topup.ts`.

---

## Phase 8.6 — Performance and polish

- **Faster first load:** page data is sent compressed and default avatars are rebuilt in the browser, so the first screen downloads roughly 220 KB (student) or 320 KB (librarian) instead of 2–3.4 MB.
- **Full page check:** every page opened as librarian, student and college staff at phone, tablet and desktop widths, in light and dark themes, with no sideways scrolling or console errors.
- **Dashboard numbers** use thousands separators.
- Added **[DEMO_DATA.md](DEMO_DATA.md)** explaining what is real and what is generated.

---

## Phase 8.7 — Quick scan and refinements

- **Scan card (top bar):** scan any student’s or faculty member’s library card from any page (or Ctrl K → “Scan a library card”). The panel shows fine to pay, books out, next due date and waiting-list status, with buttons to receive a return, renew, collect a fine (with receipt) or issue a book.
- **Issue page:** “Issue a book at the desk” placed above reserved pickups.
- **Demo login:** third button renamed Faculty.
- **Analytics:** fixed loading spinner position and removed a vertical scrollbar on the tab strip.
- **Librarian first load** no longer includes other members’ notifications.

---

## Original setup notes (kept for reference)

The original hand-off zip was applied over a fresh `create-next-app` project:

1. Create the project with the command above.
2. Unzip the phase source into the project root and overwrite generated files.
3. Delete generated `app/fonts` and `app/favicon.ico`.
4. Run `npm install` using the supplied `package.json` — it pins versions that work together.
5. Check with `npm run typecheck`, `npm run verify`, then `npm run dev`.

ShadCN components were shipped in `components/ui` with `components.json`; no `shadcn init` was needed. If adding new components, pin the CLI to a release matching Next 14, Tailwind 3 and Radix:

```bash
npx shadcn@2.1.8 add <component>
```

The newest CLI defaults to a different component style and can overwrite these files.
