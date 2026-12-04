# Architecture

This document explains how the library management system is put together: the layers, the request lifecycle, where the rules live, how data is scoped and saved, and why the design looks the way it does.

Related reading:

- [DATABASE.md](DATABASE.md) — schema, constraints and migration policy
- [API.md](API.md) — endpoint and action reference
- [SECURITY.md](SECURITY.md) — threat model and hardening
- [DEVELOPMENT.md](DEVELOPMENT.md) — code map and extension recipes

---

## 1. Goals and constraints

The system was designed for a single college library with:

- one or two staff at a circulation desk,
- roughly a thousand active members and a few thousand titles,
- occasional bursts (start of semester, exams),
- a final-year project requirement to demonstrate a complete, defensible architecture.

The main design goals were:

1. **Rules must be authoritative on the server.** A browser must never be able to issue a book, waive a fine or exceed a borrowing limit by editing client state.
2. **Two desks must not corrupt inventory.** Issuing the last copy, reserving the last copy and returning a book are race-sensitive. The database must guarantee consistency.
3. **Deployment must be trivial for a demo.** No external service is required locally, yet production must use a normal Postgres.
4. **The domain must be testable without a browser or a database.** Business rules are plain functions over arrays.
5. **Members must not see each other’s personal data.** Scoping happens on the server before serialization.
6. **First load must stay usable.** The full library is megabytes of JSON; the browser receives a scoped snapshot, compressed, and updates via patches.

Non-goals: multi-tenant library chains, real-time websockets, offline transactions, a background job scheduler, and horizontal scaling across many app instances.

---

## 2. System context

```mermaid
flowchart TB
  subgraph Users
    M[Student / Faculty]
    L[Librarian / Assistant]
  end

  subgraph "MIT Central Library app"
    WEB[Next.js web app<br/>React UI + route handlers]
    DB[(PostgreSQL<br/>PGlite or hosted)]
  end

  subgraph "Optional external services"
    OL[Open Library<br/>ISBN metadata]
    GB[Google Books<br/>ISBN metadata]
    MAIL[E-mail provider<br/>integration point]
    CDN[Cover images / avatars]
  end

  M -->|HTTPS| WEB
  L -->|HTTPS| WEB
  WEB --> DB
  WEB -.->|librarian ISBN lookup| OL
  WEB -.->|librarian ISBN lookup| GB
  WEB -.->|queueEmails hook| MAIL
  M -.->|book covers| CDN
```

The app is a single Next.js deployment. There is no separate API service or message queue. External calls are limited to ISBN lookups (librarian-triggered), remote cover images, generated avatars, Google Fonts at build time, and an optional mail provider integration.

---

## 3. Layered architecture

```mermaid
flowchart TB
  subgraph Presentation
    P1[App Router pages]
    P2[Feature components]
    P3[UI primitives]
    P1 --> P2 --> P3
  end

  subgraph "Client state"
    C1[Zustand store]
    C2[useLibrary hooks]
    C1 <--> C2
  end

  subgraph "HTTP boundary"
    H1[Route handlers]
    H2[Session + same-origin checks]
    H3[Zod action validation]
  end

  subgraph "Application services"
    S1[Action registry]
    S2[withEngine transaction]
    S3[Scope / snapshot]
    S4[Analytics service]
    S5[Extras service]
    S6[Bootstrap / top-up]
  end

  subgraph "Domain"
    D1[Pure engine actions]
    D2[Rules, policy, dates]
    D3[Copy helpers]
    D4[Analytics computation]
  end

  subgraph "Persistence"
    R1[Snapshot repository]
    R2[Migrations]
    R3[Postgres driver / PGlite]
  end

  P2 --> C2 --> C1
  C1 -->|fetch| H1
  H1 --> H2 --> H3 --> S1 --> S2
  S2 --> D1 --> D2
  S2 --> D3
  S2 --> R1 --> R3
  R2 --> R3
  H1 --> S3
  H1 --> S4 --> D4
  H1 --> S5
  S6 --> D1
  S6 --> R1
```

### 3.1 Presentation layer

- `app/` contains route segments. Most pages are thin server components that set metadata and render a client feature component.
- `components/` is grouped by feature (`admin`, `analytics`, `catalog`, `member`, `profile`, `library`, `auth`, `layout`, `shared`) plus `components/ui` for Radix/ShadCN primitives.
- `app/(app)/layout.tsx` mounts `AppShell`, which provides the sidebar, top bar, mobile navigation, command palette, theme controls, notification bell and the client-side route guard.
- `app/(auth)/login` is outside the authenticated shell.

### 3.2 Client state layer

- `store/useLibraryStore.ts` is a Zustand store holding a **server-scoped copy** of the library plus connection flags (`hydrated`, `demoMode`, `mustChangePassword`).
- `hooks/useLibrary.ts` is the read/service layer. It derives view models (catalog results, book details, member portal aggregations) from the store and exposes async write functions.
- The store contains **no business rules**. It can compute display values (days left, progress bars, waitlist position) using the same pure rule helpers for consistency, but it cannot authorise anything.
- Nothing is persisted to `localStorage` except the sidebar-collapsed preference. The source of truth is always the server.

### 3.3 HTTP boundary

All server entry points live in `app/api/*` and use the Node runtime.

- `sessionOf(req)` validates the httpOnly cookie and checks the token version against the database.
- `sameOrigin(req)` blocks cross-site form posts for mutating routes.
- Actions are validated by Zod before any rule runs. Unknown fields are stripped.
- Responses use `Cache-Control: no-store`.

### 3.4 Application services

- `server/actions.ts` is the public action registry. Each entry declares its argument schema and delegates to the engine or a server-only side effect.
- `server/run-action.ts` validates, opens the transaction through `withEngine`, and packages the result, patch or reload flag.
- `server/service.ts` owns the transaction, advisory lock, engine execution, persistence diff and e-mail queueing.
- `server/scope.ts` decides what a given user may see.
- `server/analytics.ts`, `server/extras.ts`, `server/topup.ts` and `server/bootstrap.ts` handle features around the core engine.

### 3.5 Domain layer

- `lib/engine/actions.ts` contains every mutating business operation as a pure function over a `LibraryData` snapshot.
- `lib/rules.ts` contains loan, fine, renewal, eligibility, waitlist and notification rules.
- `lib/policy.ts` maps member type + material type to borrowing limits and calculates due dates around closed days.
- `lib/engine/copies.ts` manages physical copies, barcodes and stock reconciliation.
- `lib/analytics/compute.ts` turns raw rows into report sections.

The domain layer has no React, no browser APIs and no database calls. This is what makes `npm run verify` fast and meaningful.

### 3.6 Persistence layer

- `server/db/client.ts` exposes a small `Db`/`Queryable` interface implemented by both `pg` and PGlite.
- `server/db/ddl.ts` holds ordered migrations.
- `server/db/repo.ts` loads a window of rows into a snapshot and writes back only changed rows (`loadState`, `saveDiff`, `insertAll`).

---

## 4. Request lifecycle

### 4.1 First load: `GET /api/state`

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as /api/state
  participant S as snapshotFor
  participant T as withEngine
  participant DB as Postgres

  B->>R: GET /api/state (cookie)
  R->>R: sessionOf(req)
  R->>S: snapshotFor(session)
  S->>T: withEngine(userId, scope)
  T->>DB: BEGIN + advisory lock
  T->>DB: load windowed rows
  T->>T: syncSystemState()<br/>expire holds, due-soon alerts
  T->>DB: saveDiff (housekeeping)
  T->>T: scopeFor(userId)
  T->>DB: COMMIT
  T-->>S: scoped ClientData
  S-->>R: Snapshot
  R->>R: gzip when accepted
  R-->>B: 200 JSON
```

The response is a `Snapshot`:

```ts
{
  authenticated: boolean,
  demoMode: boolean,
  mustChangePassword: boolean,
  data: LibraryData | null   // scoped
}
```

The route gzips when the client accepts gzip. The uncompressed snapshot is roughly 1.9 MB for the demo student and 2.8 MB for the librarian; compressed it is roughly 220 KB and 320 KB.

### 4.2 Mutation: `POST /api/actions/:name`

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as /api/actions/:name
  participant RA as runAction
  participant W as withEngine
  participant E as Engine
  participant DB as Postgres

  B->>A: POST { args: [...] }
  A->>A: sameOrigin + session
  A->>RA: runAction(session, name, args)
  RA->>RA: lookup action + Zod parse
  RA->>W: withEngine(actorId, run)
  W->>DB: BEGIN + pg_advisory_xact_lock(727001)
  W->>DB: loadState(actorId)
  W->>E: createEngine(data)
  W->>E: syncSystemState()
  W->>E: action(...)
  alt action fails
    E-->>W: { ok: false, error }
    W->>DB: saveDiff (housekeeping only)
    W->>DB: COMMIT
  else action succeeds
    W->>DB: saveDiff(before, after)
    W->>DB: queueEmails(...)
    W->>DB: after hooks (e.g. credentials)
    W->>DB: COMMIT
  end
  W-->>RA: result + patch
  RA-->>A: { result, patch } or { result, snapshot }
  A-->>B: 200 JSON
```

Key details:

- **The lock is held for the whole mutation.** It is a Postgres advisory transaction lock, so it releases automatically on commit or rollback. This serialises changes across desks and processes sharing the database.
- **A failed action still commits housekeeping.** Expired holds and due-soon alerts are updated by `syncSystemState()` even if the requested action is refused. The requested change itself is not applied.
- **A thrown error rolls everything back.** The route returns a generic 500 and logs the action name.
- **Writes are differential.** Only rows whose serialized values changed are inserted/updated; rows that disappeared are deleted (except append-only activity).
- **After hooks run inside the same transaction.** Creating credentials for a newly enrolled member is atomic with creating the member.

### 4.3 Patch response

For ordinary actions the server returns:

```ts
{
  result: { ok: true, data: ..., message?: "..." } | { ok: false, error: "..." },
  patch: {
    users?: { upsert: User[], remove: string[] },
    books?: { upsert: Book[], remove: string[] },
    loans?: { upsert: Loan[], remove: string[] },
    // ... reservations, fines, reviews, wishlist, notifications, activity
    settings?: LibrarySettings
  }
}
```

The patch is computed by diffing the actor’s scoped view **before** and **after** the change (`lib/patch.ts`). This means a member never receives another member’s private rows even indirectly through a patch.

Demo reset and demo top-up return a full `snapshot` instead (`reload: true`), because nearly everything changes.

### 4.4 Browser-side ordering

Replies can arrive out of order (a slow background refresh versus a fast action). The store keeps two counters:

- `started` increments for every request.
- `applied` records the highest sequence whose snapshot/patch was applied.

Snapshots are only applied when newer than the last applied sequence. Patches are applied in arrival order and only touch changed rows.

---

## 5. Authentication and authorisation

### 5.1 Credentials

- Passwords are hashed with **bcrypt** (`bcryptjs`), cost 10 in production.
- Demo accounts use cost 4 because the passwords are public and start-up seeds about 1,000 credentials.
- Credentials live in a separate `credentials` table (`password_hash`, `token_version`, `must_change`).
- Unknown identifiers are still compared against a dummy hash so “no such user” and “wrong password” take similar time.

### 5.2 Sessions

- A successful sign-in issues a **JWT (HS256)** signed with `AUTH_SECRET`.
- The JWT is stored in the `lms_session` cookie: `httpOnly`, `SameSite=Lax`, `Secure` when the request is HTTPS, path `/`, 7-day expiry.
- The payload carries the user id and a `token_version`.
- Every request re-reads the credential row. If the token version no longer matches, the session is rejected. Changing a password increments the version, signing that account out everywhere else.
- The cookie is httpOnly, so page scripts cannot read it.

### 5.3 Sign-in identifiers

`server/credentials.ts` accepts either:

- a non-empty e-mail address, case-insensitively, or
- a non-empty university roll number, exactly.

Students use roll numbers; faculty and staff use e-mail.

### 5.4 Sign-in throttling

`server/rate-limit.ts` allows eight failed attempts per `IP | identifier` in ten minutes. It is in-memory and therefore per process. A successful sign-in clears the counter.

### 5.5 Role checks

There are two independent concepts:

1. **`role`** — `"admin"` or `"member"`. Used for portal access and high-level permissions.
2. **`staffRole`** — `"librarian"`, `"assistant"` or `null`. Used to restrict sensitive staff actions.

Enforcement happens in three places:

- **UI/navigation** — `canAccess()` hides admin routes from members and member-only routes from staff.
- **Action registry** — wrappers such as `librarianOnly` refuse assistants, and explicit `isStaff` checks guard notices, requests and desk actions.
- **Domain engine** — `requireAdmin()` and `mayActFor()` are the final authority. For example, a member cannot issue a loan even if they forge a request, and a member can only renew their own loan.

Because extra fields are stripped by Zod and the engine ignores fields such as `role`, `status` and `memberCode` on a member update, privilege escalation through the update endpoint is not possible (covered by `verify-server.ts`).

### 5.6 Data scoping

`server/scope.ts` builds the client snapshot:

| Data | Librarian | Member |
| --- | --- | --- |
| `users` | All active/suspended users; default avatars omitted | Self plus reviewers (stubbed: no e-mail, phone, roll, registration, member code) |
| `books` | All | All |
| `copies` | Empty (fetched per title via `/api/copies`) | Empty |
| `loans` | Window loaded by the repository | Own loans plus other members’ open loans with an anonymous user id |
| `reservations` | Window loaded | Own plus waiting/ready reservations, anonymised |
| `fines` | Window loaded | Own only |
| `reviews` | All | All |
| `wishlist` | Window loaded | Own only |
| `notifications` | Own only | Own only |
| `activity` | Recent 100 | Empty |
| `settings` | All | All (needed for limits and hours) |

Anonymous ids are deterministic per viewer and target (`anon-<hash>`), so a row keeps the same pseudonym across updates. This gives members accurate “copies free” and “#3 in line” displays without exposing identities.

---

## 6. Domain model

```mermaid
erDiagram
  USERS ||--o| CREDENTIALS : has
  USERS ||--o{ LOANS : borrows
  USERS ||--o{ RESERVATIONS : places
  USERS ||--o{ FINES : owes
  USERS ||--o{ REVIEWS : writes
  USERS ||--o{ WISHLIST : saves
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ VISITS : visits
  USERS ||--o{ BOOK_REQUESTS : asks
  USERS ||--o| EMAIL_PREFS : chooses
  USERS ||--o{ OUTBOX : receives
  BOOKS ||--o{ COPIES : has
  BOOKS ||--o{ LOANS : lent
  BOOKS ||--o{ RESERVATIONS : held
  BOOKS ||--o{ REVIEWS : reviewed
  BOOKS ||--o{ WISHLIST : saved
  LOANS ||--o| FINES : generates
  COPIES ||--o| LOANS : physical_copy
  ACTIVITY }o--o| USERS : actor
  NOTICES }o--o| USERS : author

  USERS {
    text id PK
    text member_code UK
    text name
    text email
    text role
    text tier
    text department
    int semester
    text roll_no
    text reg_no
    text status
    text staff_role
    timestamptz joined_at
    timestamptz left_at
  }
  CREDENTIALS {
    text user_id PK
    text password_hash
    int token_version
    boolean must_change
  }
  BOOKS {
    text id PK
    text isbn
    text title
    text author
    text material
    text subject
    jsonb course_codes
    int total_copies
    int available_copies
    jsonb shelf_location
  }
  COPIES {
    text id PK
    text book_id FK
    text barcode UK
    text status
    timestamptz acquired_at
  }
  LOANS {
    text id PK
    text book_id FK
    text user_id FK
    text copy_id FK
    timestamptz issued_at
    timestamptz due_at
    timestamptz returned_at
    int renewal_count
    timestamptz return_requested_at
  }
  RESERVATIONS {
    text id PK
    text book_id FK
    text user_id FK
    text status
    timestamptz hold_expires_at
    timestamptz resolved_at
  }
  FINES {
    text id PK
    text user_id FK
    text loan_id
    numeric amount
    numeric original_amount
    text status
  }
  REVIEWS {
    text id PK
    text book_id FK
    text user_id FK
    int rating
    text comment
  }
  WISHLIST {
    text user_id FK
    text book_id FK
    timestamptz added_at
  }
  NOTIFICATIONS {
    text id PK
    text user_id FK
    text type
    text title
    text message
    boolean read
    text dedupe_key
  }
  ACTIVITY {
    text id PK
    text type
    text message
    timestamptz created_at
    text actor_id
  }
  SETTINGS {
    int id PK
    jsonb data
  }
  VISITS {
    text id PK
    text user_id FK
    timestamptz entered_at
    timestamptz left_at
  }
  EMAIL_PREFS {
    text user_id PK
    boolean opt_in
    text token UK
  }
  OUTBOX {
    text id PK
    text user_id FK
    text to_email
    text subject
    text body
    text kind
  }
  BOOK_REQUESTS {
    text id PK
    text user_id FK
    text title
    text status
  }
  NOTICES {
    text id PK
    text title
    text body
    timestamptz expires_at
    text author_id
  }
```

Types for all of these are in `types/library.ts`. The database mapping, constraints and loading windows are documented in [DATABASE.md](DATABASE.md).

### 6.1 Inventory model

A **book** is a title. A **copy** is a physical, barcoded item belonging to that title. `books.total_copies` and `books.available_copies` are maintained as derived counts so list views and eligibility checks are cheap, while the `copies` table holds the authoritative individual state (`available`, `on_loan`, `lost`, `damaged`, `withdrawn`).

`lib/engine/copies.ts` and `lib/engine/audit.ts` keep the two in sync. The verification suites run an inventory audit after mutating scenarios and require zero discrepancies.

### 6.2 Reservation lifecycle

```mermaid
stateDiagram-v2
  [*] --> waiting: join waitlist (no free copy)
  [*] --> ready: reserve for pickup (free copy)
  waiting --> ready: copy returned / added<br/>promoteWaitlist
  waiting --> cancelled: member cancels
  ready --> fulfilled: book issued
  ready --> cancelled: member cancels
  ready --> expired: hold window passes
  expired --> [*]
  fulfilled --> [*]
  cancelled --> [*]
```

When a hold expires or is cancelled, `promoteWaitlist` hands the copy to the next waiting member and emits a notification. This runs both during `syncSystemState()` and immediately after returns, cancellations and stock changes.

### 6.3 Loan, fine and notification rules

- A loan is overdue from the calendar day after its due date.
- The recorded fine is `daysOverdue × dailyLateFee`, rounded to two decimals, created when the book is returned.
- Unpaid fines at or above `fineBlockThreshold` block new borrowing.
- Renewal is refused when overdue, when the item type is non-renewable, when `maxRenewals` is reached, or when another member is waiting.
- Due dates move to the next open day at closing time, skipping closed weekdays and holidays.
- System notifications are deduplicated by `dedupeKey` (`overdue:<loan>`, `due-soon:<loan>:<renewal>`, `hold-ready:<reservation>`).

---

## 7. Persistence strategy

### 7.1 Snapshot in, diff out

The engine works with arrays, not SQL. For each mutation:

1. `loadState(actorId)` reads a **window** of rows into a `LibraryData`-shaped object.
2. The engine mutates a copy in memory.
3. `saveDiff(before, after)` compares serialized rows and emits inserts, updates and deletes.

The `before.snapshot` map stores each row’s primary key and serialized values. Comparison is therefore exact and does not depend on object identity.

Why this design:

- The domain stays simple, pure and fully testable.
- Writes are targeted; there is no need to rewrite the whole library.
- The same rules run in tests without a database.

Trade-off: every mutation pays the cost of loading the working window. For a college-sized library this is milliseconds to a few hundred milliseconds. A very large installation should move to query-driven actions.

### 7.2 Working window

The repository does **not** load every historical row into every request. It loads:

- all active/suspended users,
- all books and copies (copies are then dropped from the client scope),
- open loans or loans returned in the last 60 days, plus the actor’s own loans,
- open reservations or those resolved in the last 60 days, plus the actor’s own,
- pending fines or those resolved in the last 90 days, plus the actor’s own,
- reviews and wishlist entries for active/suspended users,
- notifications from the last 45 days, plus the actor’s own,
- the latest 100 activity entries.

Full history remains in the database and is read by analytics. See [DATABASE.md](DATABASE.md#4-working-window).

### 7.3 Two database implementations

`server/db/client.ts` defines `Queryable` and `Db`. Both implementations expose the same `query`, `exec` and `transaction` methods:

- **`pg`** uses a pool (`DATABASE_POOL_MAX`, default 5).
- **PGlite** uses a single embedded instance stored in `.data/pglite`, or memory for tests.

Because the SQL is standard Postgres, the same migrations, constraints and queries run in both. The connection is cached on `globalThis` so Next.js dev hot-reloads do not open duplicate pools.

### 7.4 Consistency guards

- `pg_advisory_xact_lock(727001)` serialises all library mutations.
- Unique partial index `loans_one_active_copy` prevents a member from holding two open loans of the same title.
- Unique partial index `reservations_one_open` prevents duplicate open reservations.
- `books_copies_sane` prevents negative or over-total availability.
- Foreign keys cascade for most child rows; fines intentionally keep `loan_id`/`book_id` as plain columns so financial records survive catalogue deletion.

---

## 8. Client state and synchronisation

`useLibraryBootstrap()` runs once in the root provider:

- fetches `/api/state` on mount,
- polls every 60 seconds while the tab is visible,
- refreshes when the tab becomes visible again.

`applySnapshot()` replaces the scoped data and fills default avatars back in (the server omits them to save bytes). `/api/state` is compressed; action patches are small.

The catalog and member views are derived with `useMemo` from the store. Server components are used for metadata and route structure; interactive screens are client components.

The only client persistence is the sidebar preference (`localStorage["lms-sidebar-collapsed"]`). A tiny inline script in `app/layout.tsx` applies it before first paint.

---

## 9. Analytics pipeline

```mermaid
flowchart LR
  DB[(Postgres<br/>full history)] -->|loadAnalyticsInput| RAW[Raw typed rows]
  RAW --> CACHE[30-second in-process cache]
  CACHE --> BUILD[buildReport<br/>pure computation]
  BUILD --> REPORT[Report sections]
  REPORT --> UI[Analytics page]
  REPORT --> CSV[CSV export]
  REPORT --> PDF[PDF export]
```

- `server/analytics.ts` reads users, books, loans, fines, reservations, wishlist and visits directly from the database, not from the client snapshot.
- Rows are converted to epoch milliseconds and typed structures once, then cached for 30 seconds.
- `lib/analytics/compute.ts` is a pure function producing eight sections: `overview`, `circulation`, `collection`, `demand`, `members`, `fines`, `room`, `departments`.
- Filters: inclusive date range, branch, year of study and member group.
- Exports are generated client-side from the returned report (`lib/analytics/export.ts`).
- The route requires the staff (`admin`) role, so the librarian and the assistant can open it.

SQL does the heavy filtering by date range where useful; the report computation handles grouping, comparisons with the previous period, occupancy and department breakdowns.

---

## 10. Extras subsystem

Some features sit beside the circulation engine and are read/written directly because they are not part of the core loan state:

- e-mail preferences and the outbox (`email_prefs`, `outbox`),
- book requests (`book_requests`),
- notices (`notices`),
- reading-room visits (`visits`),
- semester rollover.

They still obey the same session and role checks. For example:

- members see only their own requests and outbox;
- only staff can answer requests or post notices;
- only staff can see the reading room;
- the assistant can check visitors in/out but cannot roll semesters over.

`queueEmails` runs inside the mutation transaction, after `saveDiff`. It looks at notifications created by the change, finds members who opted in and have an address, and writes an outbox row with an unsubscribe link. In demo mode nothing is sent. A real deployment calls its mail provider here.

The reading-room desk automatically closes stale visits from earlier days at 17:00 IST so the seat count does not drift.

---

## 11. Demo data and top-up

```mermaid
flowchart LR
  SEED[mulberry32 seed 158001] --> PEOPLE[people.ts]
  SEED --> CATALOG[catalog.ts]
  PEOPLE --> HISTORY[history.ts simulation]
  CATALOG --> HISTORY
  HISTORY --> DATA[LibraryData + visits + passwords]
  DATA --> INSERT[insertAll]
  INSERT --> DB[(Postgres)]
  DB --> TOPUP[topUp: replay gap ≤ 125 days]
  TOPUP --> DB
```

- `data/seed.ts` generates a deterministic library relative to “now”.
- `data/demo/people.ts` builds current students, alumni, leavers, faculty and staff.
- `data/demo/catalog.ts` builds 3,636 titles from `data/syllabus.json` and general-reading books.
- `data/demo/history.ts` simulates three years of visits, loans, returns, fines, holds, reviews and wishlists using the real rules.
- `server/topup.ts` replays missing open days through the real engine with a temporarily overridden clock, so new records are indistinguishable from desk activity. It refuses gaps over 125 days and tells the operator to reset.
- `instrumentation-node.ts` triggers top-up at server start in demo mode.

The demo generator and the top-up are covered by `scripts/verify.ts` and `scripts/verify-topup.ts`.

---

## 12. UI architecture

- **Route groups:** `(auth)` for sign-in, `(app)` for the authenticated shell.
- **Guard:** `AppShell` waits for hydration, redirects signed-out visitors to `/login?next=…`, forces first-time password changes to `/profile`, and keeps each role in its own portal.
- **Navigation:** `components/layout/nav-config.ts` is the single list of destinations and the access rule.
- **Command palette:** Ctrl/Cmd + K searches pages, actions, books and (for staff) members, and offers quick scan.
- **Responsive:** desktop sidebar (≥768 px) and mobile bottom navigation plus slide-over menu.
- **Theming:** `next-themes` with class strategy; theme toggle in the top bar and profile.
- **Accessibility:** skip link, labelled controls, keyboard focus handling, reduced-motion-friendly transitions, responsive tables and dialogs.
- **PWA:** manifest, icons, theme colour and viewport settings. No service worker, so there is no offline mode.
- **First-load performance:** gzip snapshot, omitted default avatars, background route prefetch in development, compressed payload.

The UI talks to the server only through the store and the few read endpoints (`/api/copies`, `/api/extras/*`, `/api/analytics`, `/api/isbn`).

---

## 13. Key design decisions

| Decision | Rationale | Trade-off |
| --- | --- | --- |
| Server owns all rules | Prevents tampering and keeps one source of truth | Server round-trip for every change |
| Pure engine over arrays | Fast, deterministic tests; no ORM coupling | Loads a working window per mutation |
| Snapshot + diff persistence | Small targeted writes with simple domain code | Diffing overhead; not ideal at massive scale |
| Scoped snapshot to browser | Members never receive others’ PII | Duplicated data on the wire; patches must be scoped too |
| Patches after actions | Keeps UI responsive without refetching megabytes | Ordering and merge logic on the client |
| Global advisory lock | Guarantees serialisable inventory changes across desks | One writer at a time |
| PGlite default | Zero-setup demo, real Postgres semantics | Single process, not serverless-friendly |
| Separate credentials table | Password data isolated from domain snapshots | Extra join on sign-in |
| Token version revocation | Password change logs out other sessions | One credential read per request |
| E-mail outbox | Safe demo, testable, auditable | No delivery without an integration |
| Lazy housekeeping | No scheduler or worker to operate | Expiry/alert timing depends on app usage |
| Deterministic demo | Reproducible tests and presentations | Seeded data must be reset for production |

---

## 14. Scaling and limits

Comfortable at college scale (thousands of members, tens of thousands of historical loans). Known scaling limits:

- **Whole-window load per mutation.** At hundreds of thousands of live rows, move each action to targeted SQL.
- **Global write lock.** Correct but serialises all writes. At high concurrency, shard by library or use finer-grained locking.
- **In-memory login limiter.** Per process; use Redis for multiple instances.
- **Analytics recomputation.** Cached for 30 seconds; a warehouse or materialised views would be better for very large histories.
- **PGlite.** One process only. Production must use `DATABASE_URL`.
- **No background worker.** Expired holds and alerts are processed on request.

These are deliberate scope choices for a college library and a final-year project, not accidental omissions.

---

## 15. Directory responsibilities

| Path | Responsibility |
| --- | --- |
| `app/` | Routes, metadata, API route handlers |
| `components/` | UI by feature and shared primitives |
| `hooks/` | Client selectors and derived view models |
| `store/` | Zustand store and remote action calls |
| `lib/engine/` | Pure domain actions, copies, audit |
| `lib/rules.ts`, `policy.ts` | Loan/fine/eligibility/calendar rules |
| `lib/schemas.ts` | Shared Zod schemas |
| `lib/academics.ts`, `makaut.ts` | Departments, courses, university number formats |
| `lib/import.ts`, `csv.ts` | CSV parsing and row validation |
| `lib/analytics/` | Report types, computation, exports |
| `server/` | Auth, actions, transactions, scoping, extras, analytics, top-up |
| `server/db/` | Connection, migrations, snapshot repository |
| `data/` | Demo generator, syllabus, source sheets, sample CSV |
| `scripts/` | Verification and maintenance scripts |
| `types/` | Domain types |
