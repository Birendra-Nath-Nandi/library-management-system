# Workflows

This page follows each real-world task through the system, from the person at the counter to the rows written in the database. It is the practical companion to [ARCHITECTURE.md](ARCHITECTURE.md) (how the machine works) and [USER_GUIDE.md](USER_GUIDE.md) (what to click).

Each workflow lists the **trigger**, the **steps**, the **rules** and the **records** that change.

Related: [API.md](API.md), [DATABASE.md](DATABASE.md), [SETUP.md](SETUP.md).

---

## 1. Sign in and first password

### Member (student)

```mermaid
sequenceDiagram
  participant S as Student
  participant L as /login
  participant A as /api/auth/login
  participant DB as Postgres

  S->>L: roll number + password
  L->>A: POST { email: roll, password }
  A->>DB: find user by roll_no
  A->>A: bcrypt.compare
  alt wrong
    A-->>L: 401 "Incorrect roll number or password."
  else correct but must_change
    A-->>L: snapshot with mustChangePassword = true
    L->>L: redirect to /profile
  else correct
    A-->>L: snapshot
    L->>L: redirect to /dashboard
  end
```

- Students sign in with their **university roll number**; faculty and staff with **e-mail**.
- The first password is the date of birth as `DDMMYYYY`. It is marked `must_change` in `credentials`.
- The shell forces a password change before any other page opens.
- Passing the `changePassword` action bumps `token_version`, so every other session for that account is signed out.
- Rate limit: eight failures per `IP | identifier` in ten minutes.

### Staff

Same route, e-mail identifier. A librarian lands on `/admin/dashboard`; an assistant does too, with fewer allowed actions.

---

## 2. Enrolling a member

### Single enrolment

**Members → Enrol member**

1. Choose tier: Student, Faculty or Staff.
2. For a student, enter `roll_number`, `registration_number`, name, date of birth and gender. Branch, admission year, lateral status and current semester are **derived** from the two numbers (`lib/makaut.ts`).
3. For faculty/staff, enter name, e-mail, phone, department and reading goal.
4. Submit. The server:
   - validates the numbers and uniqueness (roll, registration, e-mail),
   - derives `department`, `semester`, `memberCode`,
   - creates the `users` row,
   - hashes the temporary password and inserts `credentials` with `must_change = true`,
   - writes an activity entry.

The temporary password is the birth date as `DDMMYYYY`; it is returned once so the desk can hand it over. It is never stored in plain text and never returned again (including bulk imports).

### Bulk import

**Members → Import CSV**

1. Download the template (columns `roll_number`, `registration_number`, `name`, `date_of_birth`, …).
2. Upload a CSV up to **600 rows**.
3. The browser parses and previews each row using the same validators as the server (`lib/import.ts`).
4. Valid rows are sent in batches of **40** to `importMembers`.
5. Each batch is one transaction. The reply reports created users and failed row indexes; passwords are omitted in bulk.

Common row failures: duplicate roll/registration, invalid number format, numbers that disagree on the admission year, missing date of birth, or a first-year lateral entry.

---

## 3. Finding a book

**Catalog** (members and staff)

- Free-text search matches title, author, ISBN and course name.
- Filters: branch/department, semester, course code, genre, material type, subject, availability, publication year, minimum rating and collection (syllabus vs general).
- The catalog is computed from the scoped `books` snapshot plus derived metadata; no network call is needed.
- Opening a title shows availability, shelf location, copies, reviews and actions (reserve, waitlist, wishlist, review).

**Books** (staff)

- Search and filter the whole catalog.
- Add, edit, bulk-change genre, delete (librarian only) and export CSV.
- Inspect copies per title, change a copy's status, print labels.
- Add a book by ISBN: `/api/isbn` merges Open Library and Google Books. Only found fields are filled; nothing is invented.

---

## 4. Borrowing

There are three ways a book leaves the shelf.

### 4.1 Reserve for pickup (member-initiated)

```mermaid
stateDiagram-v2
  [*] --> ready: reserveForPickup (a copy is free)
  ready --> fulfilled: desk issues it
  ready --> cancelled: member cancels
  ready --> expired: pickup window passes
  expired --> [*]
  fulfilled --> [*]
  cancelled --> [*]
```

1. A member opens a title with a free copy and chooses **Reserve for pickup**.
2. The server creates a `reservations` row with `status = 'ready'` and `hold_expires_at = now + holdWindowDays` (3 days by default).
3. The copy is effectively held for that member: availability shows the hold and other members cannot take it.
4. At the desk, staff open **Circulation → Issue**, find the pickup and scan the member card. `issueLoan` fulfils the reservation and creates the loan.
5. If the member does not collect it before the window closes, `syncSystemState()` (or the next action) expires the hold and offers the copy to the next person waiting.

### 4.2 Join the waitlist (no copy free)

1. When no copy is available, the member chooses **Join waitlist**.
2. A reservation is created with `status = 'waiting'`; the member sees their queue position.
3. When a copy is returned (or added), `promoteWaitlist`:
   - finds the oldest waiting reservation,
   - flips it to `ready`, sets the pickup deadline,
   - creates a `hold_ready` notification (deduplicated),
   - queues an e-mail if the member opted in.
4. The promoted member can then collect it at the desk exactly like a pickup.

A member cannot hold two open reservations of the same title (`reservations_one_open`), nor two open loans of the same title (`loans_one_active_copy`).

### 4.3 Issue at the desk (walk-in)

**Circulation → Issue → Issue a book at the desk**

1. Scan the library card (QR or Code 128) or type the member ID/roll number.
2. Scan or select the book.
3. The server checks eligibility:
   - account is active (not suspended, alumni or left),
   - member type may borrow that material,
   - per-material limit not reached (ready holds count),
   - unpaid fines below the block threshold (₹50 by default),
   - no existing open loan of the same title,
   - a physical copy is available.
4. If any check fails, the action returns a readable refusal and writes nothing.
5. On success it:
   - picks an `available` copy (or the barcode supplied),
   - creates a `loans` row with `due_at` = closing time of the next open day,
   - sets the copy to `on_loan` and decrements `available_copies`,
   - fulfils any reservation,
   - logs activity (`card scanned` or `manual_id`) and notifies the member.

```mermaid
sequenceDiagram
  participant Desk
  participant API as /api/actions/issueLoan
  participant W as withEngine
  participant E as Engine
  participant DB as Postgres

  Desk->>API: [userId, bookId, "card_scan"]
  API->>W: transaction + advisory lock
  W->>DB: load working window
  W->>E: checkEligibility + issueLoan
  alt refused
    E-->>Desk: { ok:false, error }
  else allowed
    E->>DB: insert loan, update copy/book, fulfil hold
    E->>DB: notification + activity + outbox
    E-->>Desk: { ok:true, loan } + patch
  end
```

### Loan periods (defaults)

| Member | Material | Max | Days | Renewable |
| --- | --- | --- | --- | --- |
| Student | Text book | 3 | 10 | Yes |
| Student | Book bank | 2 | 180 | No |
| Student | Reference | 3 | 1 | No |
| Student | Question paper | 6 | 1 | No |
| Staff | Text book | 5 | 180 | Yes |
| Staff | Reference | 3 | 1 | No |
| Staff | Question paper | 3 | 1 | No |

Departmental copies are desk-only (max 0). All of this is editable in **Rules & Settings**.

---

## 5. Returning a book and fines

### Member asks for a return

**My Shelf → Return** calls `requestReturn`, which sets `return_requested_at`. The book is still on loan; it just tells the desk the member is coming. Nothing about availability changes yet.

### Desk completes the return

**Circulation → Return**

1. Scan the book barcode or find the loan.
2. `processReturn`:
   - closes the loan (`returned_at`),
   - returns the copy to `available` and increments stock,
   - computes overdue days from the day after `due_at`,
   - creates a `fines` row if overdue (`days × dailyLateFee`, ₹2/day default),
   - creates a `fine` notification,
   - promotes the next waiting member,
   - logs activity.

Overdue calculation is calendar-day based and rounds to two decimals.

### Collecting a fine

**Circulation → Fines**

- **Collect** marks a pending fine `paid` and notifies the member. A printable receipt is available.
- **Adjust** (librarian only) changes the amount of a pending fine.
- **Waive** (librarian only) sets the amount to zero and marks it waived.
- **Add manual fine** covers damage or loss not tied to a return.

Unpaid fines at or above the block threshold stop new borrowing until settled.

---

## 6. Renewing a loan

**My Shelf → Renew** (or the scan panel at the desk)

`renewLoan` is refused when:

- the loan is already overdue,
- the material is non-renewable,
- `renewal_count` has reached `maxRenewals` (2 by default),
- another member is waiting for the title.

On success the due date moves to the next open day and `renewal_count` increases. A member can only renew their own loan; staff can renew on their behalf.

---

## 7. Reading room

**Circulation → Reading room** (150 seats)

1. Scan or type a member to check them in. `checkInVisitor` refuses:
   - non-members, alumni and leavers,
   - someone already inside,
   - a full room.
2. The desk sees who is inside and the day's count.
3. Check-out closes the visit.
4. Visits left open from a previous day are closed automatically at 17:00 IST so the seat count never drifts.

---

## 8. Requests and notices

### Book request

1. A member submits a title, optional author and note (maximum five open requests).
2. Staff see it under **Requests & notices → Book requests**.
3. Staff answer with **Ordered**, **Added** or **Declined** plus a short reply.
4. The member gets a notification, and an outbox e-mail if they opted in.

### Notice

Staff post a notice with an optional lifetime in days. Active notices appear in **Library info**; staff can include expired ones and delete notices.

---

## 9. E-mail notifications and unsubscribe

- Members opt in from **Profile**. They must have an e-mail address.
- `queueEmails` runs inside the action transaction after the change is saved.
- It looks at notifications created by the action, finds opted-in members with an address, and writes an `outbox` row containing an unsubscribe link.
- In demo mode nothing is sent; staff can read the outbox under **Requests & notices → E-mails**.
- In production, integrate a mail provider inside `queueEmails` (`server/extras.ts`).
- The public `/unsubscribe/[token]` page and `POST /api/unsubscribe` turn e-mail off using the token.

---

## 10. Semester rollover

Run each January and July from **Rules & Settings → Semester rollover** (librarian only).

1. **Preview** (`rolloverSemester(false)`) reports how many students would move up, how many would graduate and how many stay unchanged.
2. **Apply** (`rolloverSemester(true)`):
   - increments `semester` for continuing students,
   - graduates final-year students (`status = 'alumni'`, `left_at` set),
   - leaves first-year lateral logic and non-students alone.
3. The plan is computed against the MAKAUT admission year, so running it twice in the same term changes nothing.

Assistants cannot run it.

---

## 11. Demo data lifecycle

### Top-up

- Runs automatically at server start in demo mode (`instrumentation-node.ts`).
- Also available from **Rules & Settings → Demo data → Bring demo up to today**.
- `topUp` temporarily overrides the clock and replays each missing open day through the real engine.
- Gaps over **125 days** are refused with advice to reset.

### Reset

- **Profile → Reset demo data** (any staff account, demo mode only) truncates the domain tables and reseeds.
- `npm run db:reset` deletes `.data/pglite`; the next start recreates everything.
- Both are demo-mode only.

---

## 12. Analytics

**Analytics** (librarian)

1. Pick a period (or a preset), branch, year of study and member group.
2. `/api/analytics` loads raw rows from the database (not the browser snapshot), caches them for 30 seconds and runs `buildReport`.
3. Eight sections appear: overview, circulation, collection, demand, members, fines, room, departments.
4. Each section exports to CSV or PDF from the returned report.

The numbers reconcile with direct SQL counts; `scripts/verify-analytics.ts` checks this.

---

## 13. Copy status: lost, damaged, withdrawn

**Books → title → Copies**

- A copy can be marked `lost`, `damaged` or `withdrawn` only while it is not on loan.
- The change resynchronises `total_copies` / `available_copies`, promotes holds if stock changes, and logs activity.
- Marking a copy lost lowers the title's usable stock; the book stays in the catalog.
- Deleting a title is refused while any copy is on loan.

---

## 14. What happens on every write

Whatever the workflow, every action follows the same envelope:

1. Same-origin check and session read.
2. Zod validation of positional arguments (unknown fields stripped).
3. `withEngine`: `BEGIN`, advisory lock `727001`, load working window.
4. `syncSystemState()`: expire holds, raise due-soon and overdue alerts.
5. Run the pure rule.
6. On refusal: commit housekeeping only, return a readable error.
7. On success: `saveDiff`, queue e-mails, run after-hooks, `COMMIT`.
8. Return `{ result, patch }`; the browser applies the patch.

This is why a refused action never partially changes the library and why two desks cannot corrupt stock.
