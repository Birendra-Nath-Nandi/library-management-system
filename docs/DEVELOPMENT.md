# Development guide

This page is for someone changing the code: where everything lives, the conventions to follow, and recipes for common changes.

Read first: [ARCHITECTURE.md](ARCHITECTURE.md). Reference: [API.md](API.md), [DATABASE.md](DATABASE.md), [TESTING.md](TESTING.md).

---

## 1. Project map

```text
app/
  layout.tsx                 root layout, fonts, theme script
  page.tsx                   redirects to the right home for the role
  globals.css                Tailwind layers and CSS variables
  (auth)/login/              sign-in page
  (app)/layout.tsx           authenticated shell (AppShell)
  (app)/dashboard/           member dashboard
  (app)/catalog/             catalog explorer (Suspense for search params)
  (app)/shelf/               loans, renewals, history
  (app)/card/                digital library card
  (app)/profile/             profile, password, preferences
  (app)/library/             library info, hours, notices
  (app)/admin/dashboard/     librarian dashboard
  (app)/admin/circulation/   issue, return, fines, reading room
  (app)/admin/books/         inventory, copies, import, ISBN
  (app)/admin/members/       enrolment, import, status
  (app)/admin/requests/      book requests, notices, outbox
  (app)/admin/analytics/     reports
  (app)/admin/settings/      rules, holidays, rollover, demo
  api/                       route handlers (see API.md)

components/
  ui/                        ShadCN-style primitives (button, dialog, table, ...)
  layout/                    AppShell, sidebar, top bar, mobile nav, command palette
  admin/                     feature panels for the staff portal
  analytics/                 report viewer and exports
  auth/                      login form and demo buttons
  catalog/                   catalog grid, filters, book sheet
  member/                    dashboard, shelf, card
  profile/                   profile and password forms
  library/                   info page pieces
  shared/                    page header, skeletons, empty states, KPI cards
  providers.tsx              theme, tooltip, toaster, bootstrap

hooks/
  useLibrary.ts              selectors, derived view models, bootstrap
  useAdmin.ts                staff-specific helpers
  useMediaQuery.ts, useSidebar.ts

store/
  useLibraryStore.ts         Zustand store: snapshot, patches, callAction

lib/
  engine/actions.ts          all mutating business rules (pure)
  engine/copies.ts           copies, barcodes, stock sync
  engine/audit.ts            inventory reconciliation
  rules.ts                   loans, fines, renewals, eligibility, notifications
  policy.ts                  member/material limits and due dates
  schemas.ts                 Zod schemas shared with the server
  academics.ts               departments, courses, syllabus access
  makaut.ts                  roll/registration parsing, semester maths
  import.ts                  CSV parsing and row validation
  patch.ts                   snapshot diff for action replies
  analytics/                 types, compute, export
  isbn.ts, csv.ts, format.ts, id.ts, names.ts, constants.ts

server/
  db/client.ts               pg / PGlite connection and migration entry
  db/ddl.ts                  ordered migrations (append only)
  db/repo.ts                 working-window load, saveDiff, insertAll
  service.ts                 withEngine: lock, load, run, save, commit
  actions.ts                 public action registry + Zod schemas
  run-action.ts              validate, execute, package reply
  scope.ts                   role-based serialization
  auth.ts, credentials.ts    hashing, JWT, session lookup
  http.ts                    json, sameOrigin, cookies
  rate-limit.ts              in-memory sign-in limiter
  bootstrap.ts               seed or first librarian, reset
  topup.ts                   demo replay
  analytics.ts, extras.ts    read models and extra features
  isbn-lookup.ts             Open Library + Google Books
  env.ts                     demo-mode flag

data/
  seed.ts                    deterministic demo generator
  demo/people.ts, catalog.ts, history.ts, calendar.ts, rng.ts
  syllabus.json              generated course/catalog data
  sheets/*.xlsx              MAKAUT source workbooks
  sample-students.csv        import example

scripts/
  verify.ts                  domain suite
  verify-server.ts           backend/auth/scoping/race suite
  verify-analytics.ts        analytics cross-check
  verify-topup.ts            demo replay check
  db-reset.ts                delete local PGlite
  build-syllabus.ts          rebuild syllabus.json

types/
  library.ts                 all domain types
```

---

## 2. Conventions

### TypeScript

- Strict mode. No `any` unless isolating an external shape; prefer `unknown` and narrow.
- Domain types live in `types/library.ts`. Do not duplicate them in components.
- Server-only code stays under `server/`; never import it from a client component.
- Use the `@/*` path alias.

### Components

- Pages are server components that export `metadata` and render one client feature component.
- Interactive screens start with `"use client"`.
- Group by feature; shared primitives go in `components/ui` or `components/shared`.
- Use the existing `PageHeader`, `EmptyState`, `Skeleton`, `KpiCard` patterns before adding new layout code.
- Prefer semantic HTML and labelled controls; every icon-only button needs `aria-label`.

### Styling

- Tailwind utilities, with CSS variables for the palette (`globals.css`).
- Use `cn()` from `lib/utils` to merge classes.
- Test light and dark themes and the 375 px, 768 px and 1280 px widths.
- Avoid horizontal scrolling; tables scroll inside their container.

### Rules

- Business rules live in `lib/engine/actions.ts` and `lib/rules.ts`, never in components.
- The engine is pure: it receives `LibraryData` and returns `ActionResult`.
- Server actions validate arguments with Zod. Unknown fields must be stripped, not trusted.
- Any new permission check belongs in the action registry **and** the engine.

### Data access

- Reads in the browser come from the store, not from ad-hoc fetches.
- Mutations always go through `callAction` in the store.
- Server-side features outside the engine (notices, requests, outbox) query through `Queryable` in `server/extras.ts`.

---

## 3. Recipe: add an action

Example: a “mark a copy as reference-only” action.

1. **Types** — add any new input/output to `types/library.ts`.
2. **Rule** — implement the operation in `lib/engine/actions.ts` inside `createActions`, returning `ok(...)` or `fail("...")`. Enforce `requireAdmin()` / ownership here.
3. **Registry** — add an entry to `ACTIONS` in `server/actions.ts` with a Zod tuple schema:
   ```ts
   markReferenceOnly: def(z.tuple([id]), (c, [copyId]) => act(c).markReferenceOnly(copyId)),
   ```
4. **Client** — add a method to the store (`store/useLibraryStore.ts`) that calls `callAction("markReferenceOnly", [id])`.
5. **UI** — call it from the relevant component and handle `ok` / `error`.
6. **Tests** — add a case to `scripts/verify.ts` (rule) and, if permissions matter, `scripts/verify-server.ts`.
7. Run `npm run typecheck && npm run verify && npm run verify:server`.

Action arguments are positional. Optional trailing arguments are padded with `undefined` before validation.

---

## 4. Recipe: add a page

1. Create `app/(app)/<route>/page.tsx`:
   ```tsx
   import type { Metadata } from "next";
   import { MyView } from "@/components/<area>/my-view";

   export const metadata: Metadata = { title: "My page" };

   export default function MyPage() {
     return <MyView />;
   }
   ```
2. Add the client component under `components/<area>/`.
3. Use `useSearchParams` only inside a `<Suspense>` boundary (see catalog, shelf, circulation pages).
4. Add the destination to `components/layout/nav-config.ts` for the right roles.
5. If it is staff-only, confirm `canAccess` and any API route enforce it.
6. Add a skeleton for the loading state.
7. Check the mobile bottom navigation and command palette.

---

## 5. Recipe: add a database column

1. Append a migration in `server/db/ddl.ts`:
   ```ts
   { version: 5, name: "add book edition", sql: `ALTER TABLE books ADD COLUMN edition text NOT NULL DEFAULT '';` }
   ```
2. Add the field to the matching type in `types/library.ts`.
3. Map it in `server/db/repo.ts` inside the `books` `TableSpec` (`c("edition", "text")`).
4. Update the seed in `data/seed.ts` / `data/demo/catalog.ts` if demo rows need it.
5. Update forms and schemas if it is editable.
6. Add a verification case.
7. Run `npm run typecheck`, `npm run verify`, `npm run verify:server`.
8. For a local PGlite database, the migration runs on next start. Existing rows get the default.

Never edit a migration that has already shipped. Append a new one.

---

## 6. Recipe: add a setting

1. Add the key to `LibrarySettings` in `types/library.ts`.
2. Give it a default in `DEFAULT_SETTINGS` (`lib/constants.ts`).
3. Validate it in `settingsSchema` (`lib/schemas.ts`).
4. Use it in `lib/policy.ts` or `lib/rules.ts`.
5. Add a control to `components/admin/settings-view.tsx`.
6. The repository merges stored settings over defaults, so old rows pick up the new key automatically.
7. Add a test.

---

## 7. Recipe: add a CSV column

1. Add the header and alias in `lib/import.ts` (`checkColumns`, row mapper).
2. Validate it with the shared schema.
3. Update the template generator.
4. The browser preview and the server both use the same functions, so they stay in sync.
5. Add a parsing test to `scripts/verify.ts`.

---

## 8. Debugging

| Problem | Where to look |
| --- | --- |
| Action returns a refusal | `result.error` from the engine; the rule that calls `fail(...)` |
| 400 from an action | Zod schema in `server/actions.ts`; check argument order and types |
| 401 loops | cookie not set (HTTPS/Secure), expired token, or `token_version` mismatch |
| 403 on a write | `sameOrigin` failed (missing/mismatched `Origin`) or role refused |
| Empty or stale UI | `/api/state` response, `hydrated` flag, browser console |
| Inventory mismatch | `auditInventory` in `lib/engine/audit.ts`; run `npm run verify` |
| PGlite lock error | two servers on the same `.data/pglite` |
| Slow mutation | size of the working window; check `TABLES` in `server/db/repo.ts` |

The dev server logs action failures as `[action:<name>]`. Server errors never leak stack traces to the browser.

Useful commands:

```bash
npm run typecheck
npm run lint
npm run verify
npm run verify:server
npx tsx scripts/verify-analytics.ts
npx tsx scripts/verify-topup.ts
npm run build
```

---

## 9. Code review checklist

- [ ] Rule lives in the engine, not the component.
- [ ] Server validates and strips unknown fields.
- [ ] Permissions enforced in registry **and** engine.
- [ ] Works for member, librarian and assistant as appropriate.
- [ ] Light and dark theme, mobile and desktop.
- [ ] Keyboard accessible; icon buttons labelled.
- [ ] No `console.log` left in client code.
- [ ] Typecheck, lint, tests and build pass.
- [ ] Docs updated if behaviour, setup or the API changed.

---

## 10. Release checklist

1. `npm ci` from a clean checkout.
2. `npm run typecheck`
3. `npm run lint`
4. `npm run verify`
5. `npm run verify:server`
6. `npx tsx scripts/verify-analytics.ts`
7. `npx tsx scripts/verify-topup.ts`
8. `npm run build`
9. Manual smoke test: sign in as librarian and student; issue and return a book; collect a fine; load analytics; export CSV.
10. Confirm environment variables for the target platform.
11. Back up the production database before deploying migrations.

See [TESTING.md](TESTING.md) and [DEPLOYMENT.md](DEPLOYMENT.md).
