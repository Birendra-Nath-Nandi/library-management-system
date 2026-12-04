# User guide

Everyday instructions for the three kinds of people who use the library system:

- **Members** — students, faculty and staff who borrow books.
- **Librarian** — runs the library and has full access.
- **Assistant librarian** — works the desk with some restrictions.

The demo accounts are listed at the end. Setup and deployment are separate documents: [SETUP.md](SETUP.md), [DEPLOYMENT.md](DEPLOYMENT.md).

---

## 1. Getting around

- **Desktop:** a sidebar on the left. Collapse it with the toggle; the choice is remembered.
- **Mobile:** a bottom bar with the main destinations; the menu button opens the rest.
- **Command palette:** press **Ctrl + K** (Windows/Linux) or **Cmd + K** (macOS) to jump to a page, an action, a book, or (for staff) a member.
- **Theme:** the sun/moon button switches light, dark or system.
- **Notifications:** the bell shows unread alerts (due soon, overdue, holds, fines).
- **Sign out:** your avatar menu, or the palette.

You only see the pages your role allows. A member who opens an admin URL is sent back to their own portal, and vice versa.

---

## 2. Members

### 2.1 Signing in

- **Students:** roll number and password.
- **Faculty and staff:** e-mail and password.
- The first password is your **date of birth as DDMMYYYY** (14 May 2003 → `14052003`).
- On first sign-in you must choose a new password before anything else opens.
- After eight wrong attempts you are locked out for ten minutes.

> The demo student's roll number and password are printed on the login page, because they change with the academic year.

### 2.2 Dashboard

Shows:

- books currently on loan and their due dates,
- items due soon or overdue,
- pending fines,
- your reading goal and progress,
- recommendations and recent activity.

### 2.3 Catalog

- Search by title, author, ISBN or course name.
- Filter by branch, semester, course, genre, material type, subject, availability, year and rating.
- Open a title to see the description, shelf location, copies, reviews and actions.
- **Reserve for pickup** when a copy is free: the library holds it for you for three days.
- **Join waitlist** when everything is out: you are told your position and notified when a copy is ready.
- **Want to read** saves the title to your wishlist.
- **Review** is available after you have borrowed the title (one review per title).

Your course books are grouped by branch and semester, so the recommended reading for your term is easy to find.

### 2.4 My Shelf

- **Active loans:** title, due date, days left.
- **Renew:** extends the loan when allowed. Renewal is refused if the book is overdue, the item is non-renewable, you have reached the limit, or someone is waiting.
- **Return:** tells the desk you are bringing the book back. The book stays on your account until staff process it.
- **History:** past loans.
- **Waitlist:** holds and their status.

### 2.5 Digital card

Your library card with a **QR code** and a **Code 128 barcode**. Show it at the desk so staff can scan it. The same card can be printed. If the camera or card fails, staff can type your roll number.

### 2.6 Profile

- Change your password.
- Set an annual reading goal.
- Choose whether to receive e-mail copies of notifications (you need an e-mail address).
- Switch the theme.

### 2.7 Library info

Opening hours, borrowing rules, contact details, holidays and notices from the library.

### 2.8 Requests and notices

- Submit a **book request** (up to five open at a time).
- Read the library's reply: ordered, added or declined.
- Read current notices.

---

## 3. Librarian

The librarian sees everything. The sidebar has: Dashboard, Circulation, Books, Members, Analytics, Requests & Notices, Rules & Settings, Catalog, Library info, Profile.

### 3.1 Dashboard

- Titles, copies, books on loan, active members and fines to collect.
- Circulation over time and demand by department.
- Items needing attention: overdue loans, pickups waiting, new requests.
- Quick links into the desk.

### 3.2 Circulation desk

Four tabs.

**Issue**

- **Issue a book at the desk:** scan the member card (or type the roll number / member ID), then scan or choose the book.
- **Reserved pickups:** members waiting to collect. Select one and scan the card to fulfil it.
- The system checks eligibility and refuses with a clear reason (suspended, limit reached, fines, already borrowed, no copy free).
- Use **card scan** when you scanned the card; **manual ID** is recorded when you typed it.

**Return**

- Scan the book or find the loan.
- The system closes the loan, returns the copy, calculates any fine and offers the book to the next person waiting.
- Overdue fine: **₹2 per day** by default.

**Fines**

- **Collect:** marks a fine paid and prints a receipt.
- **Adjust:** change the amount of a pending fine.
- **Waive:** set it to zero.
- **Add manual fine:** for damage or loss not tied to a return.

**Reading room**

- 150 seats.
- Check a member in by scanning or searching; check them out when they leave.
- The room refuses duplicate entries and a full room.

### 3.3 Books

- Search, filter and sort the catalogue.
- **Add a book:** enter details or look up an ISBN. The lookup merges Open Library and Google Books and fills only the fields it finds.
- **Edit** a title; the number of copies can change but not below the copies on loan.
- **Copies:** see every barcoded copy, its status, and who has it.
- **Change copy status:** available, lost, damaged, withdrawn. Stock updates automatically. A copy on loan cannot be changed.
- **Bulk genre:** select titles and set the genre.
- **Import CSV:** add many titles at once (template provided, up to 600 rows).
- **Export CSV:** download the catalogue.
- **Labels:** print barcode labels for a title's copies.
- **Delete:** librarian only, and refused if any copy is on loan.

### 3.4 Members

- Search by name, roll number, e-mail or member code.
- Filter by department and status.
- **Enrol member:** one student, faculty or staff member. For students, branch and semester come from the roll and registration numbers.
- **Import CSV:** up to 600 students; the preview flags bad rows.
- **Edit:** name, contact, department, semester, reading goal and identifiers.
- **Suspend / reactivate:** stops or restores borrowing. Librarian accounts cannot be suspended.
- **Reset password:** issue a new temporary password.

The temporary password is the member's birth date as `DDMMYYYY`. It is shown once at enrolment.

### 3.5 Analytics

- Pick a period (7, 30, 90 days or custom), branch, year of study and member group.
- Eight sections: overview, circulation, collection, demand, members, fines, reading room, departments.
- Compare with the previous period.
- Export any section to **CSV** or **PDF**.

The numbers come from the whole database, not from what the browser has loaded.

### 3.6 Requests & notices

- **Book requests:** answer with Ordered, Added or Declined and a short reply.
- **Notices:** post a notice with an optional lifetime; delete old ones.
- **E-mails:** the outbox. In demo mode nothing is sent; in production this is what would go to members who opted in.

### 3.7 Rules & Settings

- **Borrowing policies:** limits and loan days per member type and material; renewable flag.
- **Renewals, late fee, fine block threshold, hold window.**
- **Opening hours and closed weekdays.**
- **Holidays:** due dates skip them.
- **Semester rollover:** preview, then apply (January and July).
- **Demo data:** bring up to today or reset (demo mode only).

Changing a rule affects new loans and returns. Existing due dates are not rewritten.

### 3.8 Quick scan

The **Scan card** button in the top bar (or Ctrl/Cmd + K → “Scan a library card”) works from any page. Scan a member's card to see:

- fines to pay,
- books out and the next due date,
- waiting-list status.

From there you can receive a return, renew, collect a fine (with receipt) or issue a book.

### 3.9 Assistant restrictions

If you are the assistant librarian, the system hides or refuses:

- waiving or adjusting fines,
- changing rules and settings,
- semester rollover,
- deleting books,
- bringing the demo up to today.

In demo mode the Profile page also offers **Reset demo data** to any staff account. It is a development tool and is absent from a production deployment.

Everything else at the desk — issuing, returns, collecting fines, reading room, books, members, requests, notices, analytics — is available.

---

## 4. Common tasks at a glance

| Task | Where |
| --- | --- |
| Issue a reserved book | Circulation → Issue → Reserved pickups |
| Issue to a walk-in | Circulation → Issue → Issue a book at the desk |
| Take a return | Circulation → Return |
| Collect a fine | Circulation → Fines → Collect |
| Check someone into the reading room | Circulation → Reading room |
| Add a title | Books → Add book (or ISBN) |
| Add many titles | Books → Import CSV |
| Enrol a student | Members → Enrol member |
| Add many students | Members → Import CSV |
| Suspend a borrower | Members → find → Suspend |
| Answer a book request | Requests & notices → Book requests |
| Post a notice | Requests & notices → Notices |
| Change loan rules | Rules & Settings → Borrowing policies |
| Move students up a semester | Rules & Settings → Semester rollover |
| Export reports | Analytics → section → CSV / PDF |
| Refresh the demo | Rules & Settings → Demo data |

---

## 5. Demo accounts

| Role | Sign in with | Password |
| --- | --- | --- |
| Librarian — Ms. Archana Dey | `librarian@mitbishnupur.ac.in` | `admin123` |
| Assistant librarian — Ms. Puja Barik | `pbarik@mitbishnupur.ac.in` | `admin123` |
| Student — 4th year CSE | shown on the login page (changes yearly) | birth date as `DDMMYYYY` |
| Faculty | use the **Faculty** button | chosen automatically |

- The one-click **Librarian / Student / Faculty** buttons appear only in demo mode.
- The demo student's credentials are computed from the current academic year, so trust the login page.
- Demo passwords are public by design. Never expose demo mode to the internet; see [SECURITY.md](SECURITY.md).

---

## 6. If something goes wrong

| What you see | What to do |
| --- | --- |
| “Incorrect e-mail/roll number or password” | Check the identifier; students use the roll number, not e-mail. |
| “Too many attempts” | Wait ten minutes, or ask the librarian to restart the server in development. |
| Forced to the profile page | First sign-in: change the temporary password. |
| Cannot borrow: fines | Pay pending fines at the desk; the block clears below the threshold. |
| Cannot renew | Overdue, non-renewable, limit reached, or someone is waiting. |
| Book not available | Join the waitlist; you will be notified when a copy is ready. |
| Hold expired | The pickup window passed; reserve again or join the waitlist. |
| Camera does not open | Use HTTPS or localhost, allow camera access, close other camera apps. |
| Changes not visible to another user | The page refreshes on focus and every minute; reload to force it. |
| Demo looks out of date | Rules & Settings → Demo data → Bring demo up to today, or reset. |

For server-side problems, contact the administrator and include the page, the action and the time.
