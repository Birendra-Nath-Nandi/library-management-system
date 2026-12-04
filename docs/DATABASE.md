# Database guide

The system stores everything in **PostgreSQL**. Locally that is PGlite (Postgres compiled to WebAssembly, stored in `./.data/pglite`); in production it is any hosted Postgres. The same schema, SQL and constraints run in both.

This page covers the effective schema, constraints, how the application reads and writes data, migrations, backup and reset.

Related: [ARCHITECTURE.md](ARCHITECTURE.md#7-persistence-strategy), [CONFIGURATION.md](CONFIGURATION.md), [DEPLOYMENT.md](DEPLOYMENT.md).

---

## 1. Connection and lifecycle

`server/db/client.ts` exposes one shared connection per server process.

```ts
interface Queryable {
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(sql: string): Promise<void>;
}

interface Db extends Queryable {
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
```

- If `DATABASE_URL` is set, a `pg.Pool` is used (`DATABASE_POOL_MAX`, default 5).
- Otherwise PGlite opens `PGLITE_DIR` (default `.data/pglite`). `PGLITE_DIR=memory` is used by tests.
- The promise is cached on `globalThis.__lmsDb` so dev hot reloads do not open duplicate pools.
- On open:
  1. migrations run (`server/db/ddl.ts`),
  2. `bootstrap()` seeds an empty database (demo or first librarian),
  3. `instrumentation-node.ts` triggers the demo top-up in demo mode.

Production requires a real Postgres. PGlite is single-process, so it is unsuitable for serverless or multiple app instances.

---

## 2. Migrations

Migrations are an ordered array in `server/db/ddl.ts`:

```ts
export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  { version: 1, name: "initial schema", sql: `...` },
  // append only
];
```

Rules:

1. **Append new entries at the end.** Never edit a migration that has already run in a real database.
2. Give each migration a new integer `version` and a short descriptive `name`.
3. Put multiple statements in one `sql` string; they run inside a transaction.
4. `migrate()` creates `schema_migrations` and runs pending entries under `pg_advisory_xact_lock(727000)`, so two starting instances cannot both apply a migration.
5. After adding a table or column used by the domain, update `types/library.ts` and the `TABLES` specification in `server/db/repo.ts`.

Current versions:

| Version | Name | Adds |
| --- | --- | --- |
| 1 | initial schema | users, credentials, books, loans, reservations, fines, reviews, wishlist, notifications, activity, settings |
| 2 | roll-number sign-in, optional ISBN and email | `reg_no`, partial unique indexes, optional ISBN |
| 3 | copies, material types, gender, staff roles, visits | copies, material/subject, member statuses, left_at, gender, staff_role, visits |
| 4 | email preferences, outbox, book requests, notices | email_prefs, outbox, book_requests, notices |

---

## 3. Effective schema

The list below shows the schema after all migrations, not the original version 1.

### 3.1 `users`

Member and staff accounts.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | e.g. `u-s001` |
| `member_code` | text, unique | printed on the card, e.g. `MIT-2026-0001` |
| `name` | text | |
| `email` | text | unique when non-empty, case-insensitive |
| `role` | text | `admin` or `member` |
| `tier` | text | `Student`, `Faculty`, `Staff` |
| `department` | text | `CSE`, `ECE`, `EE`, `ME`, `CE`, or null |
| `semester` | int | 1–8 for students, null otherwise |
| `roll_no` | text | unique when non-empty |
| `reg_no` | text | unique when non-empty |
| `status` | text | `active`, `suspended`, `alumni`, `left` |
| `phone` | text | |
| `avatar_url` | text | empty means “rebuild the default in the browser” |
| `joined_at` | timestamptz | |
| `annual_reading_goal` | int | 1–365 |
| `left_at` | timestamptz | for alumni/leavers |
| `gender` | text | `male` or `female` |
| `staff_role` | text | `librarian`, `assistant`, or null |

Indexes and checks:

- `users_email_key` unique on `lower(email)` where `email <> ''`
- `users_roll_no_key` unique where `roll_no <> ''`
- `users_reg_no_key` unique where `reg_no <> ''`
- checks on `role`, `tier`, `semester`, `status`, `gender`, `staff_role`, `annual_reading_goal`

### 3.2 `credentials`

Kept separate from the domain snapshot.

| Column | Type | Notes |
| --- | --- | --- |
| `user_id` | text PK → users | cascade delete |
| `password_hash` | text | bcrypt |
| `token_version` | int | increment revokes sessions |
| `must_change` | boolean | first sign-in with a temporary password |

### 3.3 `books`

One row per title.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | |
| `isbn` | text | digits only, optional; unique when non-empty |
| `title`, `author` | text | |
| `genre` | text | one of `GENRES` |
| `course_codes` | jsonb | array of paper codes |
| `publisher` | text | may be empty |
| `publication_year` | int | 0 means unknown |
| `synopsis` | text | may be empty |
| `pages` | int | 0 means unknown |
| `language` | text | |
| `material` | text | `text`, `book_bank`, `reference`, `question_paper`, `departmental` |
| `subject` | text | catalogue subject |
| `cover_url` | text | remote URL or empty |
| `total_copies` | int | derived count of usable copies |
| `available_copies` | int | on-shelf count |
| `shelf_location` | jsonb | `{ aisle, shelf, section }` |
| `created_at` | timestamptz | |

Checks: `available_copies >= 0 AND available_copies <= total_copies` (`books_copies_sane`). Indexes on `material` and `subject`.

### 3.4 `copies`

One row per physical barcoded item.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | |
| `book_id` | text → books | cascade |
| `barcode` | text unique | e.g. `MIT-0012345` |
| `status` | text | `available`, `on_loan`, `lost`, `damaged`, `withdrawn` |
| `acquired_at` | timestamptz | |

Index on `book_id`.

### 3.5 `loans`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | |
| `book_id` | text → books | cascade |
| `user_id` | text → users | cascade |
| `issued_at` | timestamptz | |
| `due_at` | timestamptz | closing time of the next open day |
| `returned_at` | timestamptz | null while open |
| `renewal_count` | int | |
| `return_requested_at` | timestamptz | member asked for a desk return |
| `copy_id` | text → copies | `ON DELETE SET NULL`; null on very old records |
| `issued_by` | text | staff user id |

Indexes:

- `loans_user_idx`, `loans_book_idx`
- `loans_issued_idx`, `loans_returned_idx`
- `loans_open_idx` on `due_at` where `returned_at IS NULL`
- **`loans_one_active_copy`** unique on `(user_id, book_id)` where `returned_at IS NULL`

The last index is the database-level guarantee that a member cannot hold two open copies of one title, even if two desks race.

### 3.6 `reservations`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | |
| `book_id`, `user_id` | text | cascade |
| `created_at` | timestamptz | queue order |
| `status` | text | `waiting`, `ready`, `fulfilled`, `cancelled`, `expired` |
| `notified_at` | timestamptz | when told a copy is held |
| `hold_expires_at` | timestamptz | pickup deadline |
| `resolved_at` | timestamptz | |

Indexes: `(book_id, status)`, `user_id`, and **`reservations_one_open`** unique on `(user_id, book_id)` where status is `waiting` or `ready`.

### 3.7 `fines`

Financial records intentionally survive book deletion, so `loan_id` and `book_id` are plain columns without foreign keys.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | |
| `user_id` | text → users | cascade |
| `loan_id` | text | nullable |
| `book_id` | text | nullable |
| `amount` | numeric(10,2) | current amount, ≥ 0 |
| `original_amount` | numeric(10,2) | audit value |
| `days_overdue` | int | |
| `reason` | text | |
| `status` | text | `pending`, `paid`, `waived` |
| `created_at`, `resolved_at` | timestamptz | |

Indexes on `user_id` and `created_at`.

### 3.8 `reviews`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | |
| `book_id`, `user_id` | text | cascade |
| `rating` | int | 1–5 |
| `comment` | text | |
| `created_at` | timestamptz | |

Unique on `(book_id, user_id)` — one review per member per title. A member can only review a book they have borrowed.

### 3.9 `wishlist`

`(user_id, book_id)` composite PK, both cascade, plus `added_at`. This is the “Want to Read” list.

### 3.10 `notifications`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | |
| `user_id` | text → users | cascade |
| `type` | text | `due_soon`, `overdue`, `hold_ready`, `fine`, `info` |
| `title`, `message` | text | |
| `created_at` | timestamptz | |
| `read` | boolean | |
| `book_id` | text | optional |
| `dedupe_key` | text | prevents duplicate system alerts |

Index on `user_id`. `book_id` and `dedupe_key` are omitted from the API object when null.

### 3.11 `activity`

Append-only audit trail, trimmed to the latest 100 entries in the snapshot.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | |
| `type` | text | e.g. `loan_issued`, `fine_collected` |
| `message` | text | human-readable |
| `created_at` | timestamptz | |
| `actor_id` | text | staff member, nullable |

Index on `created_at DESC`. `appendOnly: true` in the repository means rows are never deleted by `saveDiff`.

### 3.12 `settings`

A single row (`id = 1`) containing the `LibrarySettings` JSON:

```json
{
  "policies": [
    { "group": "student", "material": "text", "max": 3, "days": 10, "renewable": true }
  ],
  "maxRenewals": 2,
  "dailyLateFee": 2,
  "fineBlockThreshold": 50,
  "holdWindowDays": 3,
  "closedWeekdays": [0],
  "openHour": 10,
  "closeHour": 17,
  "holidays": [{ "date": "2026-10-02", "name": "Gandhi Jayanti" }]
}
```

`server/db/repo.ts` merges stored settings over `DEFAULT_SETTINGS`, so newly added settings keys get defaults.

### 3.13 `visits` (reading room)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | |
| `user_id` | text → users | cascade |
| `entered_at` | timestamptz | |
| `left_at` | timestamptz | null while inside |

Indexes on `entered_at` and `user_id`. Stale visits from previous days are closed automatically at 17:00 IST by `roomState()`.

### 3.14 `email_prefs`

| Column | Type | Notes |
| --- | --- | --- |
| `user_id` | text PK → users | cascade |
| `opt_in` | boolean | |
| `token` | text unique | unsubscribe token |
| `decided_at` | timestamptz | |

No row means the member has not been asked yet. The token is regenerated when the preference is set.

### 3.15 `outbox`

Every e-mail the library would send.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | |
| `user_id` | text → users | cascade |
| `to_email` | text | |
| `subject`, `body` | text | body includes unsubscribe link |
| `kind` | text | notification type |
| `created_at` | timestamptz | |

Indexes on `(user_id, created_at DESC)` and `created_at DESC`. Demo mode never sends; production can integrate a mail provider in `queueEmails`.

### 3.16 `book_requests`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | |
| `user_id` | text → users | cascade |
| `title` | text | |
| `author`, `note` | text | |
| `status` | text | `open`, `ordered`, `added`, `declined` |
| `response` | text | librarian reply |
| `created_at`, `resolved_at` | timestamptz | |

Members may have at most five open requests (enforced in the action).

### 3.17 `notices`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | |
| `title`, `body` | text | |
| `created_at` | timestamptz | |
| `expires_at` | timestamptz | nullable |
| `author_id` | text | staff id |

Index on `created_at DESC`.

### 3.18 `schema_migrations`

`version int PK`, `name text`, `applied_at timestamptz`. Written by the migration runner.

---

## 4. Working window

The engine does not load all history on every request. `TABLES` in `server/db/repo.ts` defines what is loaded:

| Table | Loaded rows |
| --- | --- |
| `users` | status `active` or `suspended` (includes staff) |
| `books` | all |
| `copies` | all (server-side only; not sent to the browser) |
| `loans` | open, or returned in the last 60 days, or owned by the acting user; only for active/suspended users |
| `reservations` | waiting/ready, or resolved in the last 60 days, or owned by the actor |
| `fines` | pending, or resolved in the last 90 days, or owned by the actor |
| `reviews` | reviews by active/suspended users |
| `wishlist` | entries for active/suspended users |
| `notifications` | last 45 days, or owned by the actor |
| `activity` | latest 100 entries |
| `settings` | row 1 |

Full history remains in the database for analytics. If an archive feature needed older rows, it would query the database directly rather than widen this window.

---

## 5. Reading and writing

### 5.1 `loadState(actorId)`

1. For each `TableSpec`, builds `SELECT <columns> FROM <table> [WHERE ...] ORDER BY ... [LIMIT ...]`.
2. Passes `actorId` when the `WHERE` clause references `$1`.
3. Maps database values to domain values:
   - timestamps → ISO strings,
   - numerics/ints → numbers,
   - jsonb → parsed objects,
   - optional notification fields omitted when null.
4. Records each row as `primaryKey → JSON.stringify(values)` in a snapshot map.
5. Loads settings and merges defaults.

### 5.2 `saveDiff(before, after)`

1. Upserts in parent-first table order (`users`, `books`, `copies`, `loans`, …).
2. Skips rows whose serialized values are identical.
3. Deletes rows that disappeared, in child-first reverse order, except append-only `activity`.
4. Writes settings if changed.
5. Returns the number of rows touched.

`saveDiff` runs inside the same transaction as the action. A thrown error rolls back everything.

### 5.3 `insertAll`

Used by seeding and demo reset. It batches rows (chunked to stay under parameter limits) and uses `ON CONFLICT DO NOTHING`, then upserts settings. Visits are inserted separately in chunks of 5,000.

---

## 6. Constraints as a second line of defence

Application rules are primary; the database independently refuses invalid states:

| Constraint | Prevents |
| --- | --- |
| `loans_one_active_copy` | two open loans of the same title for one member |
| `reservations_one_open` | duplicate open reservations |
| `books_copies_sane` | negative or over-total stock |
| `users_email_key` / roll / reg unique indexes | duplicate identifiers |
| `books_isbn_key` | duplicate ISBN |
| `reviews (book_id, user_id)` unique | multiple reviews by one member |
| check constraints on roles, statuses, ratings, amounts | invalid enum-like values |
| foreign keys with cascade / set null | orphaned rows, except intentional financial history |

The server suite deliberately attempts a duplicate active loan and a negative stock update directly through SQL to prove these constraints work.

---

## 7. Bootstrap and reset

### Demo mode (`DEMO_MODE` not `false`)

`bootstrap()`:

1. takes `pg_advisory_xact_lock(727001)`,
2. returns if `users` is non-empty,
3. generates the demo library,
4. inserts all domain tables, visits, settings,
5. hashes and inserts demo credentials (fast bcrypt cost).

`resetDemo(tx)` truncates all domain tables, `settings`, `credentials` and `visits`, then seeds again. It can be triggered from **Profile → Reset demo data** or `npm run db:reset` (which deletes the PGlite folder so the next start recreates everything).

### Production mode (`DEMO_MODE=false`)

`bootstrap()` creates one librarian:

- `id = "u-admin"` (only for the first account),
- e-mail, password and optional name from `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`,
- normal bcrypt cost,
- no demo books or members.

The database is otherwise empty. Enrol real members and import the catalogue through the UI.

---

## 8. Backup and restore

### Hosted Postgres

```bash
pg_dump --format=custom --no-owner --file=lms.dump "$DATABASE_URL"
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" lms.dump
```

Schedule backups at the provider or with cron. Include the `credentials`, `settings`, `activity` and `outbox` tables; a domain-only dump would lock everyone out.

### PGlite

1. Stop the server (the folder must not be open).
2. Copy `.data/pglite` somewhere safe.
3. To restore, replace the folder while the server is stopped.

`npm run db:reset` deletes the local database and is irreversible.

---

## 9. Inspecting the data

With PGlite there is no external `psql` server. Use a short script:

```bash
npx tsx -e "import {getDb} from './server/db/client'; const db=await getDb(); console.log((await db.query('select count(*)::int as n from books')).rows)"
```

For hosted Postgres use `psql` normally.

Useful queries:

```sql
-- open loans with borrower and title
SELECT u.name, b.title, l.due_at
FROM loans l JOIN users u ON u.id = l.user_id JOIN books b ON b.id = l.book_id
WHERE l.returned_at IS NULL ORDER BY l.due_at;

-- stock reconciliation
SELECT b.id, b.total_copies, b.available_copies,
       count(c.id) FILTER (WHERE c.status IN ('available','on_loan')) AS usable
FROM books b LEFT JOIN copies c ON c.book_id = b.id
GROUP BY b.id HAVING b.total_copies <> count(c.id) FILTER (WHERE c.status IN ('available','on_loan'));

-- pending fines by member
SELECT u.name, sum(f.amount) AS owed
FROM fines f JOIN users u ON u.id = f.user_id
WHERE f.status = 'pending' GROUP BY u.name ORDER BY owed DESC;
```

---

## 10. Adding a table or column

1. Append a migration to `MIGRATIONS` with the next version.
2. Add the property to the matching domain type in `types/library.ts`.
3. Add the column mapping to the relevant `TableSpec` in `server/db/repo.ts` (`c("propName", "kind")`).
4. If it is a new table, add a `TableSpec` in parent-first order and include it in `LibraryData` (or handle it as an “extra” outside the snapshot).
5. Update seed generation if demo mode should include data.
6. Update `resetDemo` truncation if the table is seeded.
7. Add a verification case.
8. Run `npm run typecheck`, `npm run verify`, `npm run verify:server`.

For an “extra” feature that does not need engine rules (like notices), skip the snapshot and query the table directly through `Queryable`, as `server/extras.ts` does.
