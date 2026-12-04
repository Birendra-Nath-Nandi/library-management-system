# HTTP API reference

The browser talks to the server through a small JSON API. Mutating operations are named **actions** posted to `/api/actions/<name>`; reads use dedicated routes.

All routes use the Node runtime, are dynamic and send `Cache-Control: no-store`.

- Base URL locally: `http://localhost:3000`
- Session: `lms_session` httpOnly cookie set by sign-in
- Request body: JSON
- Response body: JSON

Related: [ARCHITECTURE.md](ARCHITECTURE.md#4-request-lifecycle), [SECURITY.md](SECURITY.md), [WORKFLOWS.md](WORKFLOWS.md).

---

## 1. Endpoint summary

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/state` | any (returns unauthenticated snapshot) | Full role-scoped snapshot, gzip when accepted |
| `POST` | `/api/auth/login` | public | Sign in with roll number or e-mail |
| `POST` | `/api/auth/demo` | demo mode | One-click librarian/student/faculty sign-in |
| `POST` | `/api/auth/logout` | signed in | Clear the session cookie |
| `POST` | `/api/actions/[name]` | signed in | Run a named mutation |
| `GET` | `/api/copies?bookId=…` | staff | List every copy of a title |
| `GET` | `/api/copies?barcode=…` | staff | Find one copy by barcode |
| `GET` | `/api/extras/prefs` | signed in | Own e-mail preference |
| `GET` | `/api/extras/notices?all=1` | signed in | Active notices (staff can include expired) |
| `GET` | `/api/extras/requests` | signed in | Book requests (own or all for staff) |
| `GET` | `/api/extras/outbox` | signed in | E-mails (own or all for staff) |
| `GET` | `/api/extras/room` | staff | Reading-room state |
| `GET` | `/api/extras/rollover` | staff | Semester rollover preview counts |
| `GET` | `/api/analytics?…` | staff (`admin` role) | Analytics report |
| `GET` | `/api/isbn?isbn=…` | staff (`admin` role) | Look up book metadata by ISBN |
| `POST` | `/api/unsubscribe` | public (token) | Turn off e-mail copies |
| `GET` | `/unsubscribe/[token]` | public page | Unsubscribe confirmation UI |

Permissions in the table are the outer layer. The domain engine enforces additional rules (for example, members may only act on their own records).

---

## 2. Authentication

### `POST /api/auth/login`

Body:

```json
{ "email": "15800123014", "password": "14052003" }
```

`email` accepts a university roll number or an e-mail address.

Success `200`:

```json
{
  "ok": true,
  "snapshot": {
    "authenticated": true,
    "demoMode": true,
    "mustChangePassword": false,
    "data": { "...": "scoped library" }
  }
}
```

The response sets `lms_session`.

Errors:

| Status | Body | When |
| --- | --- | --- |
| `400` | `{ "ok": false, "error": "Enter your email and password." }` | missing/invalid body |
| `401` | `{ "ok": false, "error": "Incorrect email or password." }` | bad credentials |
| `403` | `{ "ok": false, "error": "Request blocked." }` | cross-origin request |
| `429` | `{ "ok": false, "error": "Too many attempts. Wait a few minutes and try again." }` | more than 8 failures per IP+identifier in 10 minutes |

Rate limiting is in memory and per server process.

### `POST /api/auth/demo`

Demo mode only. Body:

```json
{ "role": "admin" }
```

Allowed roles: `admin`, `member`, `faculty`.

- `admin` → demo librarian (`u-admin`)
- `member` → demo student (`u-s001`)
- `faculty` → an active CSE faculty member with the most loans

Returns `{ ok: true, snapshot }` and sets the session cookie. Returns `404` when demo mode is off or no suitable account exists.

### `POST /api/auth/logout`

Clears the cookie. Returns `{ "ok": true }`. Requires a same-origin request.

### `GET /api/state`

Returns the `Snapshot` for the current cookie, or an unauthenticated snapshot:

```json
{
  "authenticated": false,
  "demoMode": true,
  "mustChangePassword": false,
  "data": null
}
```

When the client accepts gzip, the body is compressed (`Content-Encoding: gzip`). The store calls this on first load, every 60 seconds while visible, and when the tab regains focus.

---

## 3. Running actions

### `POST /api/actions/[name]`

Body:

```json
{ "args": ["argument 1", "argument 2"] }
```

Action arguments are positional, matching the tuple schema in `server/actions.ts`. Missing trailing optional arguments are padded with `undefined` before validation.

The signed-in user is always the actor. The server ignores any client-supplied identity for authorisation.

Success `200`:

```json
{
  "result": { "ok": true, "data": { "...": "action-specific" }, "message": "Done." },
  "patch": {
    "loans": { "upsert": [ { "...": "changed loan" } ], "remove": [] },
    "books": { "upsert": [ { "...": "changed book" } ], "remove": [] }
  }
}
```

Demo reset and demo top-up return a full snapshot instead:

```json
{ "result": { "ok": true, "data": {}, "message": "Demo data reset." }, "snapshot": { "...": "..." } }
```

Failure:

| Status | Body | When |
| --- | --- | --- |
| `400` | `{ "result": { "ok": false, "error": "..." } }` | Zod validation failed |
| `401` | `{ "result": { "ok": false, "error": "Please sign in again." }, "snapshot": { ... } }` | missing/expired session |
| `403` | `{ "result": { "ok": false, "error": "Request blocked." } }` | cross-origin |
| `404` | `{ "result": { "ok": false, "error": "Unknown action." } }` | unknown action name |
| `500` | `{ "result": { "ok": false, "error": "Something went wrong on our side. Try again." } }` | unexpected error (logged) |

Business-rule refusals return `200` with `result.ok = false` and a human-readable `error`. This lets the UI show a toast without treating every refusal as a transport error.

### 3.1 Patch format

```ts
interface TablePatch {
  upsert: unknown[];  // new or changed rows (full row objects)
  remove: string[];   // primary keys to delete
}

interface Patch {
  users?: TablePatch;
  books?: TablePatch;
  loans?: TablePatch;
  reservations?: TablePatch;
  fines?: TablePatch;
  reviews?: TablePatch;
  wishlist?: TablePatch;
  notifications?: TablePatch;
  activity?: TablePatch;
  settings?: LibrarySettings;
}
```

- `wishlist` keys are `userId|bookId`; all other tables use `id`.
- New rows are appended for `users` and `reservations` and prepended for the rest, matching the server ordering.
- The patch is derived from the actor’s scoped view, so it never leaks another member’s private data.

---

## 4. Action catalog

Arguments are shown in order. Types refer to `types/library.ts` and `lib/schemas.ts`.

### 4.1 Members and enrolment

| Action | Arguments | Who | Notes |
| --- | --- | --- | --- |
| `addMember` | `[NewMemberInput]` | staff | Enrol one member; returns the user and temporary password |
| `importMembers` | `[[NewMemberInput]]` | staff | 1–100 rows per call (UI batches 40); returns created users and failed row indexes; passwords are not returned in bulk |
| `updateMember` | `[userId, MemberPatch]` | staff | Editable subset: name, email, tier, phone, goal, department, semester, roll, registration, gender. Extra fields stripped |
| `setMemberStatus` | `[userId, "active" \| "suspended"]` | staff | Librarian accounts cannot be suspended |
| `changePassword` | `[currentPassword, newPassword]` | signed in | Minimum 6 characters; bumps token version and refreshes the caller’s cookie |

`NewMemberInput`:

```ts
{
  name: string;
  email: string;          // required for non-students
  phone: string;
  tier: "Student" | "Faculty" | "Staff";
  department: DepartmentCode | null;  // derived for students
  semester: number | null;            // derived for students
  rollNo: string;                     // students
  regNo: string;                      // students
  dob: string;                        // used only for the first password
  gender: "male" | "female";
  annualReadingGoal: number;          // 1–365
}
```

For students, branch, admission year, lateral status and current semester are derived from the roll and registration numbers. The first password is `DDMMYYYY` from `dob`; `dob` itself is never stored.

### 4.2 Books, copies and imports

| Action | Arguments | Who | Notes |
| --- | --- | --- | --- |
| `addBook` | `[BookInput]` | staff | Creates the title and its barcoded copies |
| `updateBook` | `[bookId, Partial<BookInput>]` | staff | Resizes copies; cannot drop below copies on loan |
| `deleteBooks` | `[[bookId]]` | librarian | Refused if any selected title is on loan; assistants refused |
| `bulkUpdateGenre` | `[[bookId], genre]` | staff | 1–500 ids |
| `setCopyStatus` | `[copyId, "available" \| "lost" \| "damaged" \| "withdrawn"]` | staff | Cannot change an on-loan copy; resyncs stock and promotes holds |
| `importBooks` | `[[Record<string, string>]]` | staff | 1–300 rows per call (UI batches 100); only `title` is required |

`BookInput`:

```ts
{
  isbn: string;
  title: string;
  author: string;
  genre: Genre;
  courseCodes: string[];
  publisher: string;
  publicationYear: number;   // 0 = unknown
  synopsis: string;
  pages: number;             // 0 = unknown
  language: string;
  material: "text" | "book_bank" | "reference" | "question_paper" | "departmental";
  subject: Subject;
  coverUrl: string;
  totalCopies: number;       // 1–500
  availableCopies: number;
  shelfLocation: { aisle: string; shelf: number; section: string };
}
```

### 4.3 Circulation

| Action | Arguments | Who | Notes |
| --- | --- | --- | --- |
| `issueLoan` | `[userId, bookId, "card_scan" \| "manual_id", copyBarcode?]` | staff | Checks eligibility, picks a shelf copy, creates the loan and fulfils any hold |
| `reserveForPickup` | `[bookId, userId?]` | member (self) or staff (anyone) | Creates a `ready` hold with a pickup deadline |
| `joinWaitlist` | `[bookId, userId?]` | member (self) or staff (anyone) | Only when no free copy exists; returns queue position |
| `cancelReservation` | `[reservationId]` | owner or staff | Promotes the next member in line |
| `renewLoan` | `[loanId]` | owner or staff | Enforces overdue, renewable flag, max renewals and waiting members |
| `requestReturn` | `[loanId]` | owner or staff | Marks intent to return at the desk |
| `processReturn` | `[loanId]` | staff | Completes the return, calculates a fine, restores the copy, promotes holds |

Eligibility for issuing checks:

- member exists and is not suspended,
- member type is allowed to borrow that material,
- the per-material limit (including ready holds) is not reached,
- unpaid fines are below the block threshold,
- the member does not already have the title,
- a copy is physically available (or held for that member).

### 4.4 Fines

| Action | Arguments | Who | Notes |
| --- | --- | --- | --- |
| `collectFine` | `[fineId]` | staff | Marks paid; notifies member |
| `waiveFine` | `[fineId]` | librarian | Sets amount to 0, status waived; assistants refused |
| `adjustFine` | `[fineId, amount]` | librarian | Pending fines only; assistants refused |
| `addManualFine` | `[userId, amount, reason]` | staff | For damage/loss not tied to a loan |

### 4.5 Reviews and wishlist

| Action | Arguments | Who | Notes |
| --- | --- | --- | --- |
| `submitReview` | `[{ bookId, rating, comment }]` | member | 1–5 stars; must have borrowed the title; one review per title |
| `toggleWishlist` | `[bookId]` | member | Adds/removes from “Want to Read” |

### 4.6 Notifications

| Action | Arguments | Who | Notes |
| --- | --- | --- | --- |
| `markNotificationRead` | `[notificationId]` | owner or staff | |
| `markAllNotificationsRead` | `[userId]` | owner or staff | |
| `clearNotifications` | `[userId]` | owner or staff | |

The UI applies notification changes optimistically and confirms with the server.

### 4.7 Settings, demo and rollover

| Action | Arguments | Who | Notes |
| --- | --- | --- | --- |
| `updateSettings` | `[Partial<LibrarySettings>]` | librarian | Validated by the settings schema; assistants refused |
| `topUpDemo` | `[]` | librarian, demo mode | Replays missing days; refuses gaps over 125 days |
| `resetDemoData` | `[]` | admin role, demo mode | Truncates and reseeds; returns a full snapshot |
| `rolloverSemester` | `[apply: boolean]` | librarian | `false` previews, `true` applies; graduates final-year students |

`LibrarySettings` keys: `policies`, `maxRenewals`, `dailyLateFee`, `fineBlockThreshold`, `holdWindowDays`, `closedWeekdays`, `openHour`, `closeHour`, `holidays`.

### 4.8 Requests, notices, e-mail and reading room

| Action | Arguments | Who | Notes |
| --- | --- | --- | --- |
| `submitBookRequest` | `[{ title, author, note }]` | member | Maximum five open requests |
| `resolveBookRequest` | `[requestId, "ordered" \| "added" \| "declined", response]` | staff | Notifies the member and queues e-mail if opted in |
| `addNotice` | `[{ title, body, days }]` | staff | `days` null = no expiry |
| `deleteNotice` | `[noticeId]` | staff | |
| `setEmailPref` | `[optIn, email?]` | signed in | Optionally updates own e-mail; then stores the preference |
| `checkInVisitor` | `[userId]` | staff | Refuses duplicate entry and a full 150-seat room |
| `checkOutVisitor` | `[visitId]` | staff | Closes an open visit |

---

## 5. Read endpoints

### `GET /api/copies`

Staff only.

- `?bookId=<id>` returns up to 500 copies of a title.
- `?barcode=<barcode>` returns one copy.
- Without either, `400`.

Response:

```json
{
  "copies": [
    {
      "id": "c-...",
      "bookId": "b-...",
      "barcode": "MIT-0012345",
      "status": "on_loan",
      "acquiredAt": "2024-01-01T00:00:00.000Z",
      "borrowerId": "u-s001",
      "borrowerName": "Aarav ...",
      "dueAt": "2026-12-14T11:30:00.000Z",
      "loanId": "l-..."
    }
  ]
}
```

Copies are not included in the browser snapshot even for staff; they are fetched per title.

### `GET /api/extras/[what]`

| `what` | Response |
| --- | --- |
| `prefs` | `{ optIn: boolean \| null }` |
| `notices` | notice rows; staff may add `?all=1` for expired notices |
| `requests` | book request rows; members see only their own |
| `outbox` | e-mail rows; members see only their own |
| `room` | staff only: `{ inside: [...], today: number, seats: 150 }` |
| `rollover` | staff only: `{ advance, graduate, unchanged }` |

Unknown values return `404`; insufficient permissions return `403`; no session returns `401`.

### `GET /api/analytics`

Requires the staff (`admin`) role, so both the librarian and the assistant can open it. Query parameters:

| Parameter | Values | Default |
| --- | --- | --- |
| `from` | `YYYY-MM-DD` | 30 days ago |
| `to` | `YYYY-MM-DD` | today |
| `dept` | `all`, `CSE`, `ECE`, `EE`, `ME`, `CE` | `all` |
| `year` | `all`, `1`…`4` | `all` |
| `who` | `all`, `students`, `faculty` | `all` |

Returns a `Report` with `generatedAt`, `filters`, `rangeLabel`, `previousLabel`, `population` and eight `sections`: `overview`, `circulation`, `collection`, `demand`, `members`, `fines`, `room`, `departments`. The raw rows are reused for 30 seconds.

### `GET /api/isbn`

Requires the staff (`admin`) role. `?isbn=9780262046305`.

Validates the ISBN checksum, then queries Open Library and Google Books, retries a flaky service and returns merged metadata. It never invents missing fields.

```json
{
  "ok": true,
  "source": "Open Library and Google Books",
  "metadata": {
    "title": "...",
    "author": "...",
    "publisher": "...",
    "publicationYear": 2014,
    "pages": 120,
    "language": "English",
    "synopsis": "...",
    "genre": "Technology",
    "coverUrl": "https://covers.openlibrary.org/..."
  },
  "coverUrl": "https://covers.openlibrary.org/..."
}
```

Failure: `{ "ok": false, "error": "..." }` with a clear reason (invalid ISBN, not found, offline).

### `POST /api/unsubscribe`

Public, because the token is the proof.

```json
{ "token": "..." }
```

Success: `{ "ok": true, "name": "Member name" }`. Unknown token: `404`.

The page at `/unsubscribe/[token]` calls this endpoint and shows a confirmation card.

---

## 6. Examples

### Sign in and keep the cookie

```bash
curl -c cookies.txt \
  -H "Content-Type: application/json" \
  -d '{"email":"librarian@mitbishnupur.ac.in","password":"admin123"}' \
  http://localhost:3000/api/auth/login
```

### Fetch the snapshot

```bash
curl -b cookies.txt --compressed http://localhost:3000/api/state
```

### Issue a book

```bash
curl -b cookies.txt \
  -H "Content-Type: application/json" \
  -H "Origin: http://localhost:3000" \
  -d '{"args":["u-s001","b-abc123","card_scan"]}' \
  http://localhost:3000/api/actions/issueLoan
```

### Reserve for pickup as the signed-in member

```bash
curl -b cookies.txt \
  -H "Content-Type: application/json" \
  -d '{"args":["b-abc123"]}' \
  http://localhost:3000/api/actions/reserveForPickup
```

### List copies of a title

```bash
curl -b cookies.txt "http://localhost:3000/api/copies?bookId=b-abc123"
```

---

## 7. Status codes and error shape

| Code | Meaning |
| --- | --- |
| `200` | Request completed; check `result.ok` for business success |
| `400` | Invalid body, arguments, query or ISBN |
| `401` | No valid session |
| `403` | Cross-origin request or insufficient role |
| `404` | Unknown action, extra resource or unsubscribe token |
| `429` | Sign-in rate limit |
| `500` | Unexpected server error (logged with `[action:<name>]`) |

Business errors always have the shape `{ ok: false, error: string }` where a result is returned. Transport errors may be `{ ok: false, error }`, `{ result: { ok: false, error } }` or `{ error }` depending on the route, as documented above.

---

## 8. CSRF and origin checks

Every mutating route calls `sameOrigin(req)`:

- If `Origin` is present, its host must match the request host (`x-forwarded-host` or `host`).
- If `Origin` is absent, a `Sec-Fetch-Site: cross-site` header is refused.
- Cookies are `SameSite=Lax` and bodies are JSON, adding defence in depth.

If you call the API from a script or another origin, include a matching `Origin` header or no cross-site marker.
