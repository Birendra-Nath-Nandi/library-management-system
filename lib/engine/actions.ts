/**
 * lib/engine/actions.ts
 * Every business action of the library, written against a tiny get/set state container.
 *
 * This file has no React, no browser and no database in it. The server runs it inside a database
 * transaction (server/service.ts); scripts/verify.ts runs it in memory. Passwords never pass through
 * here: credentials are handled by the server's auth layer.
 */
import { avatarFor } from "@/lib/avatar";
import { MAX_ACTIVITY_ENTRIES } from "@/lib/constants";
import { newCopies, nextBarcodeNumber, pickCopy, resizeCopies, syncCounts } from "@/lib/engine/copies";
import { bookMaterial, dueDate, policyFor, renewedDue } from "@/lib/policy";
import { formatMoney } from "@/lib/format";
import { createId } from "@/lib/id";
import {
  addDays,
  buildSystemNotifications,
  calculateFine,
  checkLoanEligibility,
  checkRenewal,
  getActiveLoans,
  getDaysOverdue,
  getFreeCopies,
  getPendingFineTotal,
  getReadyHolds,
  getWaitingQueue,
  nextMemberCode,
  round2,
  type RulesContext,
} from "@/lib/rules";
import { currentSemester, defaultPasswordFromDob, parseStudentNumbers } from "@/lib/makaut";
import { bookFormSchema, normalizeIsbn, ISBN_REGEX, settingsSchema } from "@/lib/schemas";
import { bookRowToInput } from "@/lib/import";
import type {
  ActionResult,
  DepartmentCode,
  ActivityEntry,
  ActivityType,
  AppNotification,
  Book,
  BookInput,
  Copy,
  CopyStatus,
  Gender,
  CardVerification,
  Fine,
  Genre,
  ID,
  LibraryData,
  LibrarySettings,
  Loan,
  MemberStatus,
  NewMemberInput,
  NotificationType,
  Reservation,
  ReturnOutcome,
  Review,
  User,
} from "@/types/library";

export const ok = <T>(data: T, message?: string): ActionResult<T> => ({ ok: true, data, message });
export const fail = (error: string): ActionResult<never> => ({ ok: false, error });
export const ctxOf = (s: LibraryData): RulesContext => ({
  users: s.users,
  books: s.books,
  loans: s.loans,
  reservations: s.reservations,
  fines: s.fines,
  settings: s.settings,
});

/** 8 characters, no look-alikes (0/O, 1/l/I), easy to read out at the desk. Uses the platform CSPRNG. */
export function generateTempPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

function activityEntry(type: ActivityType, message: string, actorId: ID | null, at: Date): ActivityEntry {
  return { id: createId("act"), type, message, createdAt: at.toISOString(), actorId };
}

function notification(
  userId: ID,
  type: NotificationType,
  title: string,
  message: string,
  at: Date,
  extra: Partial<AppNotification> = {}
): AppNotification {
  return { id: createId("n"), userId, type, title, message, createdAt: at.toISOString(), read: false, ...extra };
}

const trimActivity = (list: ActivityEntry[]) => list.slice(0, MAX_ACTIVITY_ENTRIES);

/**
 * Turns free shelf copies into holds for the people at the front of the waitlist.
 * Pure: returns the new reservations / notifications / activity without touching the store.
 */
function promoteWaitlist(
  s: Pick<LibraryData, "books" | "reservations" | "notifications" | "activity" | "settings">,
  bookId: ID,
  now: Date
) {
  let reservations = s.reservations;
  const notifications: AppNotification[] = [];
  const activity: ActivityEntry[] = [];
  const promotedUserIds: ID[] = [];
  const book = s.books.find((b) => b.id === bookId);
  if (!book) return { reservations, notifications, activity, promotedUserIds };

  let free = getFreeCopies(book, reservations);
  while (free > 0) {
    const next = getWaitingQueue(reservations, bookId)[0];
    if (!next) break;
    const updated: Reservation = {
      ...next,
      status: "ready",
      notifiedAt: now.toISOString(),
      holdExpiresAt: addDays(now, s.settings.holdWindowDays),
    };
    reservations = reservations.map((r) => (r.id === next.id ? updated : r));
    notifications.push(
      notification(
        next.userId,
        "hold_ready",
        "Your hold is ready",
        `"${book.title}" is set aside for you at the library desk until ${new Date(updated.holdExpiresAt!).toLocaleDateString()}.`,
        now,
        { bookId, dedupeKey: `hold-ready:${next.id}` }
      )
    );
    activity.push(activityEntry("hold_ready", `Copy of "${book.title}" is being held for the next member in line`, null, now));
    promotedUserIds.push(next.userId);
    free -= 1;
  }
  return { reservations, notifications, activity, promotedUserIds };
}

/** Members may only touch their own records; librarians can touch anyone's. */
function mayActFor(s: LibraryData, ownerId: ID): string | null {
  const me = s.users.find((u) => u.id === s.currentUserId);
  if (!me) return "Please sign in first.";
  if (me.role === "admin" || me.id === ownerId) return null;
  return "You can only manage your own records.";
}

function requireAdmin(s: LibraryData): string | null {
  const me = s.users.find((u) => u.id === s.currentUserId);
  if (!me) return "Please sign in first.";
  return me.role === "admin" ? null : "Only librarians can do that.";
}

function validateBookInvariants(
  s: LibraryData,
  input: BookInput,
  selfId?: ID
): string | null {
  const parsed = bookFormSchema.safeParse(input);
  if (!parsed.success) return parsed.error.issues[0]?.message ?? "Invalid book details.";

  const isbn = normalizeIsbn(input.isbn);
  if (isbn && !ISBN_REGEX.test(isbn)) return "Enter a valid ISBN-10 or ISBN-13.";
  if (isbn && s.books.some((b) => b.id !== selfId && b.isbn === isbn)) return "A book with this ISBN already exists.";

  const out = selfId ? getActiveLoans(s.loans, { bookId: selfId }).length : 0;
  if (input.totalCopies < out) {
    return `${out} cop${out === 1 ? "y is" : "ies are"} currently on loan, so total copies can't be below ${out}.`;
  }
  return null;
}

function welcomeNote(user: User, now: Date) {
  return notification(user.id, "info", "Welcome to the MIT Central Library", "Your digital card is ready. Reserve a book from the catalog and collect it at the library desk.", now);
}

/**
 * Builds a new member, or returns the reason it can't be enrolled. Students are identified by their
 * university roll and registration numbers; their branch comes from the roll number and their first
 * password is their birth date (DDMMYYYY).
 */
export function buildMember(s: Pick<LibraryData, "users">, existing: User[], input: NewMemberInput, now: Date): { user: User; tempPassword: string } | string {
  const isStudent = input.tier === "Student";
  const email = (input.email ?? "").trim().toLowerCase();
  if (!input.name.trim()) return "Enter the name.";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a valid email address.";
  if (email && existing.some((u) => u.email.toLowerCase() === email)) return "A member with this email already exists.";

  let roll = "", reg = "", department: DepartmentCode | null = null, semester: number | null = null, tempPassword = generateTempPassword();
  if (isStudent) {
    const nums = parseStudentNumbers(input.rollNo ?? "", input.regNo ?? "");
    if (typeof nums === "string") return nums;
    roll = nums.roll;
    reg = nums.reg;
    department = nums.department;
    semester = input.semester ?? currentSemester(nums.admissionYear, nums.lateral, now);
    if (!semester) return "This batch has already finished its 8th semester.";
    if (existing.some((u) => u.rollNo === roll)) return `Roll number ${roll} is already enrolled.`;
    if (existing.some((u) => u.regNo === reg)) return `Registration number ${reg} is already enrolled.`;
    const pw = defaultPasswordFromDob(input.dob ?? "");
    if (!pw) return "Enter a valid date of birth (DD/MM/YYYY).";
    tempPassword = pw;
  } else if (!email) {
    return "Enter an email address.";
  }
  const user: User = {
    id: createId("u"),
    memberCode: nextMemberCode(existing, now),
    name: input.name.trim(),
    email,
    role: "member",
    tier: input.tier,
    department: isStudent ? department : null,
    semester: isStudent ? semester : null,
    rollNo: roll,
    regNo: reg,
    gender: input.gender === "female" ? "female" : "male",
    staffRole: null,
    leftAt: null,
    status: "active",
    phone: (input.phone ?? "").trim(),
    avatarUrl: avatarFor(input.name.trim(), input.gender === "female" ? "female" : "male"),
    joinedAt: now.toISOString(),
    annualReadingGoal: input.annualReadingGoal || 12,
  };
  return { user, tempPassword };
}

type Get = () => LibraryData;
type Set = (patch: Partial<LibraryData>) => void;

export function createActions(get: Get, set: Set) {
  return {
      addMember: (input: NewMemberInput): ActionResult<{ user: User; tempPassword: string }> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const built = buildMember(s, s.users, input, new Date());
        if (typeof built === "string") return fail(built);
        const { user, tempPassword } = built;
        const now = new Date(user.joinedAt);
        set({
          users: [...s.users, user],
          notifications: [welcomeNote(user, now), ...s.notifications],
          activity: trimActivity([activityEntry("member_registered", `${user.name} was enrolled (${user.memberCode})`, s.currentUserId, now), ...s.activity]),
        });
        return ok({ user, tempPassword }, `${user.name} enrolled. Card ${user.memberCode} is ready.`);
      },

      /** Enrols many students at once (CSV import). Rows that can't be enrolled are reported and the rest go through. */
      importMembers: (rows: NewMemberInput[]): ActionResult<{ created: { user: User; tempPassword: string }[]; failed: { index: number; error: string }[] }> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const now = new Date();
        let users = s.users;
        const created: { user: User; tempPassword: string }[] = [];
        const failed: { index: number; error: string }[] = [];
        rows.forEach((row, index) => {
          const built = buildMember(s, users, row, now);
          if (typeof built === "string") failed.push({ index, error: built });
          else {
            users = [...users, built.user];
            created.push(built);
          }
        });
        if (created.length) {
          set({
            users,
            notifications: [...created.map((c) => welcomeNote(c.user, now)), ...s.notifications],
            activity: trimActivity([activityEntry("member_registered", `${created.length} student${created.length === 1 ? "" : "s"} imported from a spreadsheet`, s.currentUserId, now), ...s.activity]),
          });
        }
        return ok({ created, failed }, `${created.length} enrolled${failed.length ? `, ${failed.length} skipped` : ""}.`);
      },

      /* ---------------------------- books --------------------------- */

      addBook: (input: BookInput): ActionResult<Book> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const problem = validateBookInvariants(s, input);
        if (problem) return fail(problem);

        const now = new Date();
        const book: Book = {
          ...input,
          isbn: normalizeIsbn(input.isbn),
          title: input.title.trim(),
          author: input.author.trim(),
          id: createId("b"),
          createdAt: now.toISOString(),
        };
        const made = newCopies(book.id, input.totalCopies, nextBarcodeNumber(s.copies), now.toISOString());
        const stocked = { ...book, totalCopies: made.length, availableCopies: made.length };
        set({
          books: [stocked, ...s.books],
          copies: [...s.copies, ...made],
          activity: trimActivity([activityEntry("book_added", `Added "${book.title}" to the catalog`, s.currentUserId, now), ...s.activity]),
        });
        return ok(stocked, `"${book.title}" added to the catalog`);
      },

      /** Adds many books at once (CSV import). Rows already in the catalogue or with problems are reported and skipped. */
      importBooks: (rows: Record<string, string>[]): ActionResult<{ added: number; failed: { index: number; error: string }[] }> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const now = new Date();
        const seen: { title: string; author: string; isbn: string }[] = s.books.map((b) => ({ title: b.title, author: b.author, isbn: b.isbn }));
        const added: Book[] = [];
        const addedCopies: Copy[] = [];
        let barcode = nextBarcodeNumber(s.copies);
        const failed: { index: number; error: string }[] = [];
        rows.forEach((row, index) => {
          const r = bookRowToInput(row, seen);
          if (!r.ok) return failed.push({ index, error: r.error });
          seen.push({ title: r.input.title, author: r.input.author, isbn: r.input.isbn });
          const id = createId("b");
          addedCopies.push(...newCopies(id, r.input.totalCopies, barcode, now.toISOString()));
          barcode += r.input.totalCopies;
          added.push({ ...r.input, id, createdAt: now.toISOString(), availableCopies: r.input.totalCopies });
        });
        if (added.length) {
          set({
            books: [...added, ...s.books],
            copies: [...s.copies, ...addedCopies],
            activity: trimActivity([activityEntry("book_added", `Imported ${added.length} book${added.length === 1 ? "" : "s"} from a spreadsheet`, s.currentUserId, now), ...s.activity]),
          });
        }
        return ok({ added: added.length, failed }, `${added.length} book${added.length === 1 ? "" : "s"} added${failed.length ? `, ${failed.length} skipped` : ""}.`);
      },

      updateBook: (id: ID, patch: Partial<BookInput>): ActionResult<Book> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const existing = s.books.find((b) => b.id === id);
        if (!existing) return fail("Book not found.");

        const merged: Book = { ...existing, ...patch, isbn: normalizeIsbn(patch.isbn ?? existing.isbn) };
        const { id: _id, createdAt: _c, ...input } = merged;
        const problem = validateBookInvariants(s, input, id);
        if (problem) return fail(problem);

        const now = new Date();
        const resized = resizeCopies(s.copies, id, merged.totalCopies, now.toISOString());
        if (!resized) return fail("There aren't enough copies on the shelf to remove.");
        const books = syncCounts(s.books.map((b) => (b.id === id ? { ...merged, availableCopies: b.availableCopies } : b)), resized, new Set([id]));
        let next: LibraryData = { ...s, books, copies: resized };
        // More shelf copies may have appeared -> hand them to the waitlist
        const promo = promoteWaitlist(next, id, now);
        const saved = next.books.find((b) => b.id === id)!;
        set({
          books: next.books,
          copies: resized,
          reservations: promo.reservations,
          notifications: [...promo.notifications, ...s.notifications],
          activity: trimActivity([
            ...promo.activity,
            activityEntry("book_updated", `Updated "${merged.title}"`, s.currentUserId, now),
            ...s.activity,
          ]),
        });
        return ok(saved, `"${merged.title}" updated`);
      },

      deleteBooks: (ids: ID[]): ActionResult<{ deleted: number }> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const targets = s.books.filter((b) => ids.includes(b.id));
        if (targets.length === 0) return fail("No books selected.");

        const blocked = targets.filter((b) => getActiveLoans(s.loans, { bookId: b.id }).length > 0);
        if (blocked.length) {
          const names = blocked.slice(0, 2).map((b) => `"${b.title}"`).join(", ");
          return fail(
            `${names}${blocked.length > 2 ? ` and ${blocked.length - 2} more` : ""} ${blocked.length === 1 ? "is" : "are"} on loan. Return ${blocked.length === 1 ? "it" : "them"} before deleting.`
          );
        }

        const gone = new Set(targets.map((b) => b.id));
        const now = new Date();
        set({
          books: s.books.filter((b) => !gone.has(b.id)),
          copies: s.copies.filter((c) => !gone.has(c.bookId)),
          // returned-loan history, queues, reviews and wishlist entries die with the book; fines are kept for the financial record
          loans: s.loans.filter((l) => !gone.has(l.bookId)),
          reservations: s.reservations.filter((r) => !gone.has(r.bookId)),
          reviews: s.reviews.filter((r) => !gone.has(r.bookId)),
          wishlist: s.wishlist.filter((w) => !gone.has(w.bookId)),
          notifications: s.notifications.filter((n) => !n.bookId || !gone.has(n.bookId)),
          activity: trimActivity([
            activityEntry(
              "book_deleted",
              targets.length === 1 ? `Deleted "${targets[0].title}"` : `Deleted ${targets.length} books`,
              s.currentUserId,
              now
            ),
            ...s.activity,
          ]),
        });
        return ok({ deleted: targets.length }, `${targets.length} book${targets.length === 1 ? "" : "s"} deleted`);
      },

      bulkUpdateGenre: (ids: ID[], genre: Genre): ActionResult<{ updated: number }> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const idSet = new Set(ids);
        const count = s.books.filter((b) => idSet.has(b.id)).length;
        if (count === 0) return fail("No books selected.");
        set({
          books: s.books.map((b) => (idSet.has(b.id) ? { ...b, genre } : b)),
          activity: trimActivity([
            activityEntry("book_updated", `Moved ${count} book${count === 1 ? "" : "s"} to ${genre}`, s.currentUserId, new Date()),
            ...s.activity,
          ]),
        });
        return ok({ updated: count }, `${count} book${count === 1 ? "" : "s"} moved to ${genre}`);
      },

      /** Stock-taking: mark a shelf copy lost, damaged or withdrawn, or put a found or repaired one back. */
      setCopyStatus: (copyId: ID, status: Exclude<CopyStatus, "on_loan">): ActionResult<Copy> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const copy = s.copies.find((c) => c.id === copyId);
        if (!copy) return fail("Copy not found.");
        if (copy.status === "on_loan") return fail("This copy is out on loan. Return it first.");
        if (copy.status === status) return ok(copy);
        const book = s.books.find((b) => b.id === copy.bookId);
        const now = new Date();
        const next: Copy = { ...copy, status };
        const copies = s.copies.map((c) => (c.id === copyId ? next : c));
        const label = { available: "back on the shelf", lost: "marked lost", damaged: "marked damaged", withdrawn: "withdrawn" }[status];
        let books = syncCounts(s.books, copies, new Set([copy.bookId]));
        const promo = promoteWaitlist({ ...s, books }, copy.bookId, now);
        set({
          copies,
          books,
          reservations: promo.reservations,
          notifications: [...promo.notifications, ...s.notifications],
          activity: trimActivity([...promo.activity, activityEntry("copy_status", `Copy ${copy.barcode} of "${book?.title ?? "a book"}" ${label}`, s.currentUserId, now), ...s.activity]),
        });
        return ok(next, `Copy ${copy.barcode} ${label}`);
      },

      /* ------------------------- circulation ------------------------ */

      issueLoan: (userId: ID, bookId: ID, verification: CardVerification, copyBarcode?: string): ActionResult<Loan> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);

        const eligibility = checkLoanEligibility(ctxOf(s), userId, bookId);
        if (!eligibility.eligible) return fail(eligibility.reasons[0].message);

        const now = new Date();
        const book = s.books.find((b) => b.id === bookId)!;
        const user = s.users.find((u) => u.id === userId)!;
        if (userId === s.currentUserId) return fail("You can't issue a book to yourself. Ask a colleague to do it.");
        const copy = pickCopy(s.copies, bookId, copyBarcode);
        if (!copy) return fail(copyBarcode ? `Copy ${copyBarcode.trim().toUpperCase()} isn't on the shelf for this title.` : `No copies of "${book.title}" are on the shelf.`);
        const rule = policyFor(s.settings, user, bookMaterial(book));
        const loan: Loan = {
          id: createId("l"),
          bookId,
          userId,
          issuedAt: now.toISOString(),
          dueAt: dueDate(now, rule.days, s.settings),
          returnedAt: null,
          copyId: copy.id,
          issuedById: s.currentUserId,
          renewalCount: 0,
          returnRequestedAt: null,
        };
        // Taking the loan fulfils any open reservation this member had on the book
        const reservations = s.reservations.map((r) =>
          r.bookId === bookId && r.userId === userId && (r.status === "ready" || r.status === "waiting")
            ? { ...r, status: "fulfilled" as const, resolvedAt: now.toISOString() }
            : r
        );
        set({
          loans: [loan, ...s.loans],
          copies: s.copies.map((c) => (c.id === copy.id ? { ...c, status: "on_loan" as const } : c)),
          books: s.books.map((b) => (b.id === bookId ? { ...b, availableCopies: b.availableCopies - 1 } : b)),
          reservations,
          notifications: [
            notification(
              userId,
              "info",
              "Book issued",
              `"${book.title}" was issued to you. Due on ${new Date(loan.dueAt).toLocaleDateString()}.`,
              now,
              { bookId, dedupeKey: `issued:${loan.id}`, read: true }
            ),
            ...s.notifications,
          ],
          activity: trimActivity([
            activityEntry(
              "loan_issued",
              `${user.name} collected "${book.title}" (${verification === "card_scan" ? "card scanned" : "ID typed in"}, copy ${copy.barcode})`,
              s.currentUserId,
              now
            ),
            ...s.activity,
          ]),
        });
        return ok(loan, `"${book.title}" handed to ${user.name}. Due ${new Date(loan.dueAt).toLocaleDateString()}`);
      },

      reserveForPickup: (bookId: ID, userId?: ID): ActionResult<Reservation> => {
        const s = get();
        const uid = userId ?? s.currentUserId;
        if (!uid) return fail("Please sign in first.");
        const denied = mayActFor(s, uid);
        if (denied) return fail(denied);

        const book = s.books.find((b) => b.id === bookId);
        const user = s.users.find((u) => u.id === uid);
        if (!book || !user) return fail("Book or member not found.");
        if (s.reservations.some((r) => r.bookId === bookId && r.userId === uid && (r.status === "ready" || r.status === "waiting"))) {
          return fail("You already have a reservation for this book.");
        }
        const eligibility = checkLoanEligibility(ctxOf(s), uid, bookId);
        if (!eligibility.eligible) return fail(eligibility.reasons[0].message);

        const now = new Date();
        const reservation: Reservation = {
          id: createId("r"),
          bookId,
          userId: uid,
          createdAt: now.toISOString(),
          status: "ready",
          notifiedAt: now.toISOString(),
          holdExpiresAt: addDays(now, s.settings.holdWindowDays),
          resolvedAt: null,
        };
        set({
          reservations: [...s.reservations, reservation],
          notifications: [
            notification(
              uid,
              "hold_ready",
              "Ready for pickup",
              `"${book.title}" is set aside for you at the library desk until ${new Date(reservation.holdExpiresAt!).toLocaleDateString()}. Bring your digital card.`,
              now,
              { bookId, dedupeKey: `hold-ready:${reservation.id}`, read: true }
            ),
            ...s.notifications,
          ],
          activity: trimActivity([
            activityEntry("reservation_created", `${user.name} reserved "${book.title}" for pickup`, s.currentUserId, now),
            ...s.activity,
          ]),
        });
        return ok(reservation, `Reserved. Collect "${book.title}" at the library desk by ${new Date(reservation.holdExpiresAt!).toLocaleDateString()}.`);
      },

      renewLoan: (loanId: ID): ActionResult<Loan> => {
        const s = get();
        const loan = s.loans.find((l) => l.id === loanId);
        if (!loan) return fail("Loan not found.");
        const denied = mayActFor(s, loan.userId);
        if (denied) return fail(denied);

        const check = checkRenewal(ctxOf(s), loan);
        if (!check.allowed) return fail(check.reason);

        const now = new Date();
        const renewBook = s.books.find((b) => b.id === loan.bookId);
        const renewUser = s.users.find((u) => u.id === loan.userId);
        const renewRule = renewBook && renewUser ? policyFor(s.settings, renewUser, bookMaterial(renewBook)) : null;
        const renewed: Loan = {
          ...loan,
          dueAt: renewedDue(loan.dueAt, renewRule?.days || 10, s.settings),
          renewalCount: loan.renewalCount + 1,
        };
        const book = s.books.find((b) => b.id === loan.bookId);
        const user = s.users.find((u) => u.id === loan.userId);
        set({
          loans: s.loans.map((l) => (l.id === loanId ? renewed : l)),
          activity: trimActivity([
            activityEntry("loan_renewed", `${user?.name ?? "Member"} renewed "${book?.title ?? "a book"}"`, s.currentUserId, now),
            ...s.activity,
          ]),
        });
        return ok(renewed, `Renewed. New due date: ${new Date(renewed.dueAt).toLocaleDateString()}`);
      },

      requestReturn: (loanId: ID): ActionResult => {
        const s = get();
        const loan = s.loans.find((l) => l.id === loanId);
        if (!loan) return fail("Loan not found.");
        if (loan.returnedAt) return fail("This book has already been returned.");
        const denied = mayActFor(s, loan.userId);
        if (denied) return fail(denied);
        if (loan.returnRequestedAt) return fail("Return already requested. Bring the book to the library desk.");

        const now = new Date();
        const book = s.books.find((b) => b.id === loan.bookId);
        const user = s.users.find((u) => u.id === loan.userId);
        set({
          loans: s.loans.map((l) => (l.id === loanId ? { ...l, returnRequestedAt: now.toISOString() } : l)),
          activity: trimActivity([
            activityEntry("return_requested", `${user?.name ?? "Member"} is returning "${book?.title ?? "a book"}"`, s.currentUserId, now),
            ...s.activity,
          ]),
        });
        return ok(undefined, "Return requested. Hand the book in at the library desk to finish.");
      },

      processReturn: (loanId: ID): ActionResult<ReturnOutcome> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const loan = s.loans.find((l) => l.id === loanId);
        if (!loan) return fail("Loan not found.");
        if (loan.returnedAt) return fail("This loan has already been returned.");
        const book = s.books.find((b) => b.id === loan.bookId);
        const user = s.users.find((u) => u.id === loan.userId);
        if (!book || !user) return fail("Loan references a missing book or member.");

        const now = new Date();
        const returned: Loan = { ...loan, returnedAt: now.toISOString() };
        const daysOverdue = getDaysOverdue(loan, now);
        const amount = calculateFine(daysOverdue, s.settings.dailyLateFee);

        const fine: Fine | null =
          amount > 0
            ? {
                id: createId("f"),
                userId: loan.userId,
                loanId: loan.id,
                bookId: loan.bookId,
                amount,
                originalAmount: amount,
                daysOverdue,
                reason: `Returned ${daysOverdue} day${daysOverdue === 1 ? "" : "s"} late`,
                status: "pending",
                createdAt: now.toISOString(),
                resolvedAt: null,
              }
            : null;

        const copies = s.copies.map((c) => (c.id === loan.copyId && c.status === "on_loan" ? { ...c, status: "available" as const } : c));
        const books = syncCounts(s.books, copies, new Set([book.id]));
        const promo = promoteWaitlist({ ...s, books }, book.id, now);

        const newNotifications: AppNotification[] = [...promo.notifications];
        if (fine) {
          newNotifications.push(
            notification(
              user.id,
              "fine",
              "Late fee recorded",
              `A ${formatMoney(fine.amount)} late fee for "${book.title}" (${daysOverdue} day${daysOverdue === 1 ? "" : "s"}) is waiting to be paid.`,
              now,
              { bookId: book.id, dedupeKey: `fine:${fine.id}` }
            )
          );
        }

        set({
          loans: s.loans.map((l) => (l.id === loanId ? returned : l)),
          copies,
          books,
          fines: fine ? [fine, ...s.fines] : s.fines,
          reservations: promo.reservations,
          notifications: [...newNotifications, ...s.notifications],
          activity: trimActivity([
            ...promo.activity,
            ...(fine
              ? [activityEntry("fine_created", `${formatMoney(fine.amount)} late fee charged to ${user.name}`, s.currentUserId, now)]
              : []),
            activityEntry("loan_returned", `${user.name} returned "${book.title}"`, s.currentUserId, now),
            ...s.activity,
          ]),
        });

        const outcome: ReturnOutcome = {
          loan: returned,
          daysOverdue,
          fine,
          notifiedUserId: promo.promotedUserIds[0] ?? null,
        };
        const bits = [`"${book.title}" returned`];
        if (fine) bits.push(`fine ${formatMoney(fine.amount)}`);
        if (outcome.notifiedUserId) {
          const next = s.users.find((u) => u.id === outcome.notifiedUserId);
          bits.push(`${next?.name ?? "next member"} notified`);
        }
        return ok(outcome, bits.join(" · "));
      },

      /* ------------------------ reservations ------------------------ */

      joinWaitlist: (bookId: ID, userId?: ID): ActionResult<Reservation> => {
        const s = get();
        const uid = userId ?? s.currentUserId;
        if (!uid) return fail("Please sign in first.");
        const denied = mayActFor(s, uid);
        if (denied) return fail(denied);

        const book = s.books.find((b) => b.id === bookId);
        const user = s.users.find((u) => u.id === uid);
        if (!book || !user) return fail("Book or member not found.");
        if (user.status === "suspended") return fail("Suspended members can't join waitlists.");
        if (getActiveLoans(s.loans, { userId: uid, bookId }).length) return fail("You already have this book on loan.");
        if (s.reservations.some((r) => r.bookId === bookId && r.userId === uid && (r.status === "waiting" || r.status === "ready"))) {
          return fail("You're already on the waitlist for this book.");
        }
        if (getFreeCopies(book, s.reservations) > 0) return fail("A copy is available right now. Reserve it for pickup instead.");

        const now = new Date();
        const reservation: Reservation = {
          id: createId("r"),
          bookId,
          userId: uid,
          createdAt: now.toISOString(),
          status: "waiting",
          notifiedAt: null,
          holdExpiresAt: null,
          resolvedAt: null,
        };
        const position = getWaitingQueue([...s.reservations, reservation], bookId).length;
        set({
          reservations: [...s.reservations, reservation],
          activity: trimActivity([
            activityEntry("reservation_created", `${user.name} joined the waitlist for "${book.title}"`, s.currentUserId, now),
            ...s.activity,
          ]),
        });
        return ok(reservation, `You're #${position} in line for "${book.title}"`);
      },

      cancelReservation: (reservationId: ID): ActionResult => {
        const s = get();
        const r = s.reservations.find((x) => x.id === reservationId);
        if (!r) return fail("Reservation not found.");
        if (r.status !== "waiting" && r.status !== "ready") return fail("This reservation is no longer active.");
        const denied = mayActFor(s, r.userId);
        if (denied) return fail(denied);

        const now = new Date();
        const book = s.books.find((b) => b.id === r.bookId);
        const user = s.users.find((u) => u.id === r.userId);
        const cancelled: Reservation[] = s.reservations.map((x) =>
          x.id === reservationId ? { ...x, status: "cancelled" as const, resolvedAt: now.toISOString() } : x
        );
        // A cancelled hold frees the copy for the next person in line
        const promo = promoteWaitlist({ ...s, reservations: cancelled }, r.bookId, now);
        set({
          reservations: promo.reservations,
          notifications: [...promo.notifications, ...s.notifications],
          activity: trimActivity([
            ...promo.activity,
            activityEntry("reservation_cancelled", `${user?.name ?? "Member"} left the waitlist for "${book?.title ?? "a book"}"`, s.currentUserId, now),
            ...s.activity,
          ]),
        });
        return ok(undefined, "Reservation cancelled");
      },

      /* ----------------------------- fines -------------------------- */

      collectFine: (fineId: ID): ActionResult<Fine> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const fine = s.fines.find((f) => f.id === fineId);
        if (!fine) return fail("Fine not found.");
        if (fine.status !== "pending") return fail("This fine has already been settled.");

        const now = new Date();
        const user = s.users.find((u) => u.id === fine.userId);
        const updated: Fine = { ...fine, status: "paid", resolvedAt: now.toISOString() };
        set({
          fines: s.fines.map((f) => (f.id === fineId ? updated : f)),
          notifications: [
            notification(fine.userId, "info", "Payment received", `Thanks! ${formatMoney(fine.amount)} was collected at the library desk.`, now, { read: true }),
            ...s.notifications,
          ],
          activity: trimActivity([
            activityEntry("fine_collected", `Collected ${formatMoney(fine.amount)} from ${user?.name ?? "member"}`, s.currentUserId, now),
            ...s.activity,
          ]),
        });
        return ok(updated, `${formatMoney(fine.amount)} collected`);
      },

      waiveFine: (fineId: ID): ActionResult<Fine> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const fine = s.fines.find((f) => f.id === fineId);
        if (!fine) return fail("Fine not found.");
        if (fine.status !== "pending") return fail("This fine has already been settled.");

        const now = new Date();
        const user = s.users.find((u) => u.id === fine.userId);
        const updated: Fine = { ...fine, amount: 0, status: "waived", resolvedAt: now.toISOString() };
        set({
          fines: s.fines.map((f) => (f.id === fineId ? updated : f)),
          notifications: [
            notification(fine.userId, "info", "Fine waived", `Your ${formatMoney(fine.originalAmount)} fine was waived by the library.`, now, { read: true }),
            ...s.notifications,
          ],
          activity: trimActivity([
            activityEntry("fine_waived", `Waived ${formatMoney(fine.originalAmount)} fine for ${user?.name ?? "member"}`, s.currentUserId, now),
            ...s.activity,
          ]),
        });
        return ok(updated, "Fine waived");
      },

      adjustFine: (fineId: ID, newAmount: number): ActionResult<Fine> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        if (!Number.isFinite(newAmount) || newAmount < 0) return fail("Enter an amount of ₹0 or more.");
        const fine = s.fines.find((f) => f.id === fineId);
        if (!fine) return fail("Fine not found.");
        if (fine.status !== "pending") return fail("Only pending fines can be adjusted.");

        const now = new Date();
        const user = s.users.find((u) => u.id === fine.userId);
        const updated: Fine = { ...fine, amount: round2(newAmount) };
        set({
          fines: s.fines.map((f) => (f.id === fineId ? updated : f)),
          activity: trimActivity([
            activityEntry("fine_adjusted", `Adjusted ${user?.name ?? "member"}'s fine from ${formatMoney(fine.amount)} to ${formatMoney(updated.amount)}`, s.currentUserId, now),
            ...s.activity,
          ]),
        });
        return ok(updated, `Fine updated to ${formatMoney(updated.amount)}`);
      },

      addManualFine: (userId: ID, amount: number, reason: string): ActionResult<Fine> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const user = s.users.find((u) => u.id === userId);
        if (!user) return fail("Member not found.");
        if (!Number.isFinite(amount) || amount <= 0) return fail("Amount must be greater than ₹0.");
        if (reason.trim().length < 3) return fail("Add a short reason for the fine.");

        const now = new Date();
        const fine: Fine = {
          id: createId("f"),
          userId,
          loanId: null,
          bookId: null,
          amount: round2(amount),
          originalAmount: round2(amount),
          daysOverdue: 0,
          reason: reason.trim(),
          status: "pending",
          createdAt: now.toISOString(),
          resolvedAt: null,
        };
        set({
          fines: [fine, ...s.fines],
          notifications: [
            notification(userId, "fine", "New fine added", `${formatMoney(fine.amount)}: ${fine.reason}`, now, { dedupeKey: `fine:${fine.id}` }),
            ...s.notifications,
          ],
          activity: trimActivity([
            activityEntry("fine_created", `${formatMoney(fine.amount)} fine added for ${user.name} (${fine.reason})`, s.currentUserId, now),
            ...s.activity,
          ]),
        });
        return ok(fine, `${formatMoney(fine.amount)} fine added`);
      },

      /* ---------------------------- members ------------------------- */

      setMemberStatus: (userId: ID, status: MemberStatus): ActionResult<User> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const user = s.users.find((u) => u.id === userId);
        if (!user) return fail("Member not found.");
        if (user.role === "admin") return fail("Librarian accounts can't be suspended.");
        if (user.status === status) return ok(user);

        const now = new Date();
        const updated: User = { ...user, status };
        set({
          users: s.users.map((u) => (u.id === userId ? updated : u)),
          activity: trimActivity([
            activityEntry("member_status", `${user.name} was ${status === "suspended" ? "suspended" : "reactivated"}`, s.currentUserId, now),
            ...s.activity,
          ]),
        });
        return ok(updated, `${user.name} is now ${status}`);
      },

      updateMember: (userId: ID, patch: Partial<Pick<User, "name" | "email" | "tier" | "phone" | "annualReadingGoal" | "department" | "semester" | "rollNo" | "regNo" | "gender">>): ActionResult<User> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const user = s.users.find((u) => u.id === userId);
        if (!user) return fail("Member not found.");
        if (patch.email && s.users.some((u) => u.id !== userId && u.email.toLowerCase() === patch.email!.trim().toLowerCase())) {
          return fail("Another account already uses this email.");
        }
        if (patch.rollNo !== undefined && user.tier === "Student") {
          const nums = parseStudentNumbers(patch.rollNo, patch.regNo ?? user.regNo);
          if (typeof nums === "string") return fail(nums);
          if (s.users.some((u) => u.id !== userId && u.rollNo === nums.roll)) return fail(`Roll number ${nums.roll} is already enrolled.`);
          patch = { ...patch, rollNo: nums.roll, regNo: nums.reg, department: nums.department };
        }
        if (patch.annualReadingGoal !== undefined && (!Number.isInteger(patch.annualReadingGoal) || patch.annualReadingGoal < 1 || patch.annualReadingGoal > 365)) {
          return fail("Reading goal must be between 1 and 365 books.");
        }
        const updated: User = {
          ...user,
          ...patch,
          name: patch.name?.trim() || user.name,
          email: patch.email !== undefined ? patch.email.trim().toLowerCase() : user.email,
        };
        set({
          users: s.users.map((u) => (u.id === userId ? updated : u)),
          activity: trimActivity([
            activityEntry("member_updated", `Updated ${updated.name}'s profile`, s.currentUserId, new Date()),
            ...s.activity,
          ]),
        });
        return ok(updated, "Member updated");
      },

      /* ------------------------- member extras ---------------------- */

      submitReview: ({ bookId, rating, comment }: { bookId: ID; rating: number; comment: string }): ActionResult<Review> => {
        const s = get();
        if (!s.currentUserId) return fail("Please sign in first.");
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) return fail("Pick a rating from 1 to 5 stars.");
        if (comment.length > 600) return fail("Keep your review under 600 characters.");
        const book = s.books.find((b) => b.id === bookId);
        if (!book) return fail("Book not found.");
        const hasRead = s.loans.some((l) => l.userId === s.currentUserId && l.bookId === bookId);
        if (!hasRead) return fail("Borrow this book before reviewing it.");

        const now = new Date();
        const existing = s.reviews.find((r) => r.bookId === bookId && r.userId === s.currentUserId);
        const review: Review = existing
          ? { ...existing, rating, comment: comment.trim(), createdAt: now.toISOString() }
          : { id: createId("rv"), bookId, userId: s.currentUserId, rating, comment: comment.trim(), createdAt: now.toISOString() };
        const me = s.users.find((u) => u.id === s.currentUserId);
        set({
          reviews: existing ? s.reviews.map((r) => (r.id === existing.id ? review : r)) : [review, ...s.reviews],
          activity: trimActivity([
            activityEntry("review_submitted", `${me?.name ?? "A member"} rated "${book.title}" ${rating}/5`, s.currentUserId, now),
            ...s.activity,
          ]),
        });
        return ok(review, existing ? "Review updated" : "Thanks for your review!");
      },

      toggleWishlist: (bookId: ID): ActionResult<{ saved: boolean }> => {
        const s = get();
        if (!s.currentUserId) return fail("Please sign in first.");
        if (!s.books.some((b) => b.id === bookId)) return fail("Book not found.");
        const exists = s.wishlist.some((w) => w.userId === s.currentUserId && w.bookId === bookId);
        set({
          wishlist: exists
            ? s.wishlist.filter((w) => !(w.userId === s.currentUserId && w.bookId === bookId))
            : [{ userId: s.currentUserId, bookId, addedAt: new Date().toISOString() }, ...s.wishlist],
        });
        return ok({ saved: !exists }, exists ? "Removed from Want to Read" : "Saved to Want to Read");
      },

      /* ----------------------------- settings ----------------------- */

      updateSettings: (patch: Partial<LibrarySettings>): ActionResult<LibrarySettings> => {
        const s = get();
        const denied = requireAdmin(s);
        if (denied) return fail(denied);
        const merged = { ...s.settings, ...patch };
        const parsed = settingsSchema.safeParse(merged);
        if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid settings.");

        const changed = (Object.keys(patch) as (keyof LibrarySettings)[]).filter((k) => patch[k] !== s.settings[k]);
        if (changed.length === 0) return ok(s.settings);
        set({
          settings: parsed.data,
          activity: trimActivity([
            activityEntry("settings_updated", `Library rules updated (${changed.join(", ")})`, s.currentUserId, new Date()),
            ...s.activity,
          ]),
        });
        return ok(parsed.data, "Library rules saved. Changes apply immediately.");
      },
      /* -------------------------- notifications --------------------- */

      /** A member sets the e-mail address for their own account */
      setOwnEmail: (email: string): ActionResult => {
        const s = get();
        const me = s.users.find((u) => u.id === s.currentUserId);
        if (!me) return fail("Please sign in first.");
        const clean = email.trim().toLowerCase();
        if (s.users.some((u) => u.id !== me.id && u.email.toLowerCase() === clean)) return fail("Another account already uses this e-mail address.");
        set({ users: s.users.map((u) => (u.id === me.id ? { ...u, email: clean } : u)) });
        return ok(undefined);
      },

      /** Staff-only: a message from the library to one member (e.g. the answer to a book request) */
      notifyMember: (userId: ID, title: string, message: string): ActionResult => {
        const s = get();
        if (requireAdmin(s)) return fail("Only library staff can do that.");
        if (!s.users.some((u) => u.id === userId)) return fail("No such member.");
        set({ notifications: [notification(userId, "info", title, message, new Date()), ...s.notifications] });
        return ok(undefined);
      },

      markNotificationRead: (id: ID): ActionResult => {
        const s = get();
        const n = s.notifications.find((x) => x.id === id);
        if (!n) return fail("Notification not found.");
        const denied = mayActFor(s, n.userId);
        if (denied) return fail(denied);
        set({ notifications: s.notifications.map((x) => (x.id === id ? { ...x, read: true } : x)) });
        return ok(undefined);
      },

      markAllNotificationsRead: (userId: ID): ActionResult => {
        const s = get();
        const denied = mayActFor(s, userId);
        if (denied) return fail(denied);
        set({ notifications: s.notifications.map((n) => (n.userId === userId ? { ...n, read: true } : n)) });
        return ok(undefined);
      },

      clearNotifications: (userId: ID): ActionResult => {
        const s = get();
        const denied = mayActFor(s, userId);
        if (denied) return fail(denied);
        set({ notifications: s.notifications.filter((n) => n.userId !== userId) });
        return ok(undefined);
      },

      syncSystemState: (): boolean => {
        const s = get();
        const now = new Date();

        // 1. Holds that were not collected in time move on to the next member
        let reservations = s.reservations;
        const extraNotifications: AppNotification[] = [];
        const extraActivity: ActivityEntry[] = [];
        const expired = reservations.filter(
          (r) => r.status === "ready" && r.holdExpiresAt && new Date(r.holdExpiresAt).getTime() < now.getTime()
        );
        for (const r of expired) {
          const book = s.books.find((b) => b.id === r.bookId);
          reservations = reservations.map((x) =>
            x.id === r.id ? { ...x, status: "expired" as const, resolvedAt: now.toISOString() } : x
          );
          extraNotifications.push(
            notification(r.userId, "info", "Hold expired", `Your hold on "${book?.title ?? "a book"}" expired and was passed to the next member.`, now, {
              bookId: r.bookId,
              dedupeKey: `hold-expired:${r.id}`,
            })
          );
        }
        const affectedBooks = Array.from(new Set(expired.map((r) => r.bookId)));
        for (const bookId of affectedBooks) {
          const promo = promoteWaitlist({ ...s, reservations }, bookId, now);
          reservations = promo.reservations;
          extraNotifications.push(...promo.notifications);
          extraActivity.push(...promo.activity);
        }

        // 2. Due-soon / overdue / hold-ready alerts (deduped)
        const base = [...extraNotifications, ...s.notifications];
        const generated = buildSystemNotifications({ books: s.books, loans: s.loans, reservations, settings: s.settings }, base, now);

        if (expired.length === 0 && generated.length === 0) return false;
        set({
          reservations,
          notifications: [...generated, ...base],
          activity: trimActivity([...extraActivity, ...s.activity]),
        });
        return true;
      },
  };
}

export type EngineActions = ReturnType<typeof createActions>;

/** A mutable in-memory container around the actions. */
export function createEngine(initial: LibraryData) {
  let state = initial;
  const get: Get = () => state;
  const set: Set = (patch) => {
    state = { ...state, ...patch };
  };
  return { get, set, actions: createActions(get, set) };
}
