/**
 * lib/rules.ts
 * Pure, framework-free business rules. Nothing here touches React, Zustand or
 * localStorage, so the same functions can run in a server action / API route
 * when a real backend replaces the mock store.
 */
import { DUE_SOON_DAYS } from "@/lib/constants";
import { formatMoney } from "@/lib/format";
import { createId } from "@/lib/id";
import { bookMaterial, policyFor } from "@/lib/policy";
import type {
  AppNotification,
  Book,
  BookActionKind,
  EligibilityResult,
  Fine,
  IneligibilityReason,
  Loan,
  LoanStatus,
  LibrarySettings,
  RenewalCheck,
  Reservation,
  User,
  WaitEstimate,
} from "@/types/library";

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

export const MS_PER_DAY = 86_400_000;

export function addDays(date: Date | string, days: number): string {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

function startOfLocalDay(date: Date | string): number {
  const d = new Date(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). DST-safe. */
export function calendarDaysBetween(from: Date | string, to: Date | string): number {
  return Math.round((startOfLocalDay(to) - startOfLocalDay(from)) / MS_PER_DAY);
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/* ------------------------------------------------------------------ */
/* Loans                                                               */
/* ------------------------------------------------------------------ */

/** Calendar days until due (negative once overdue). */
export function daysUntilDue(loan: Pick<Loan, "dueAt">, now: Date = new Date()): number {
  return calendarDaysBetween(now, loan.dueAt);
}

/** A loan is overdue from the calendar day AFTER its due date. */
export function getDaysOverdue(
  loan: Pick<Loan, "dueAt" | "returnedAt">,
  now: Date = new Date()
): number {
  const ref = loan.returnedAt ? new Date(loan.returnedAt) : now;
  return Math.max(0, calendarDaysBetween(loan.dueAt, ref));
}

export function getLoanStatus(loan: Loan, now: Date = new Date()): LoanStatus {
  if (loan.returnedAt) return "returned";
  return getDaysOverdue(loan, now) > 0 ? "overdue" : "active";
}

/** 0-100: how much of the loan period has elapsed. Used by the due-date progress bar. */
export function getLoanProgress(
  loan: Pick<Loan, "issuedAt" | "dueAt">,
  now: Date = new Date()
): number {
  const start = new Date(loan.issuedAt).getTime();
  const end = new Date(loan.dueAt).getTime();
  if (end <= start) return 100;
  const pct = ((now.getTime() - start) / (end - start)) * 100;
  return Math.min(100, Math.max(0, Math.round(pct)));
}

export function calculateFine(daysOverdue: number, dailyFee: number): number {
  if (daysOverdue <= 0 || dailyFee <= 0) return 0;
  return round2(daysOverdue * dailyFee);
}

/** Fine accruing right now on a loan that has not been returned yet (not yet recorded as a Fine). */
export function getAccruingFine(
  loan: Loan,
  settings: LibrarySettings,
  now: Date = new Date()
): number {
  if (loan.returnedAt) return 0;
  return calculateFine(getDaysOverdue(loan, now), settings.dailyLateFee);
}

export function getActiveLoans(loans: Loan[], filter?: { userId?: string; bookId?: string }): Loan[] {
  return loans.filter(
    (l) =>
      !l.returnedAt &&
      (!filter?.userId || l.userId === filter.userId) &&
      (!filter?.bookId || l.bookId === filter.bookId)
  );
}

/* ------------------------------------------------------------------ */
/* Fines                                                               */
/* ------------------------------------------------------------------ */

/** Sum of recorded fines still owed. This is what the block threshold is compared against. */
export function getPendingFineTotal(fines: Fine[], userId: string): number {
  return round2(
    fines.filter((f) => f.userId === userId && f.status === "pending").reduce((s, f) => s + f.amount, 0)
  );
}

/* ------------------------------------------------------------------ */
/* Reservations & availability                                         */
/* ------------------------------------------------------------------ */

export function getReadyHolds(reservations: Reservation[], bookId: string): Reservation[] {
  return reservations.filter((r) => r.bookId === bookId && r.status === "ready");
}

/** Waiting + ready reservations for a book, oldest first. */
export function getQueue(reservations: Reservation[], bookId: string): Reservation[] {
  return reservations
    .filter((r) => r.bookId === bookId && (r.status === "waiting" || r.status === "ready"))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function getWaitingQueue(reservations: Reservation[], bookId: string): Reservation[] {
  return getQueue(reservations, bookId).filter((r) => r.status === "waiting");
}

/** Copies a member WITHOUT a hold can borrow right now (shelf copies minus copies held for others). */
export function getFreeCopies(book: Pick<Book, "id" | "availableCopies">, reservations: Reservation[]): number {
  return Math.max(0, book.availableCopies - getReadyHolds(reservations, book.id).length);
}

export function getBookRating(
  reviews: { bookId: string; rating: number }[],
  bookId: string
): { average: number; count: number } {
  const own = reviews.filter((r) => r.bookId === bookId);
  if (own.length === 0) return { average: 0, count: 0 };
  const avg = own.reduce((s, r) => s + r.rating, 0) / own.length;
  return { average: Math.round(avg * 10) / 10, count: own.length };
}

export interface RulesContext {
  users: User[];
  books: Book[];
  loans: Loan[];
  reservations: Reservation[];
  fines: Fine[];
  settings: LibrarySettings;
}

/** Decides what the primary button in the Book Details dialog / drawer should do for this member. */
export function resolveBookAction(
  book: Book,
  userId: string,
  ctx: Pick<RulesContext, "loans" | "reservations">
): { kind: BookActionKind; position?: number } {
  if (getActiveLoans(ctx.loans, { userId, bookId: book.id }).length > 0) return { kind: "borrowed" };

  const mine = ctx.reservations.find(
    (r) => r.bookId === book.id && r.userId === userId && (r.status === "ready" || r.status === "waiting")
  );
  if (mine?.status === "ready") return { kind: "claim_hold" };
  if (mine?.status === "waiting") {
    const idx = getWaitingQueue(ctx.reservations, book.id).findIndex((r) => r.id === mine.id);
    return { kind: "waitlisted", position: idx + 1 };
  }
  return getFreeCopies(book, ctx.reservations) > 0 ? { kind: "borrow" } : { kind: "waitlist" };
}

/* ------------------------------------------------------------------ */
/* Eligibility (issue / borrow)                                        */
/* ------------------------------------------------------------------ */

export function checkLoanEligibility(
  ctx: RulesContext,
  userId: string,
  bookId: string
): EligibilityResult {
  const reasons: IneligibilityReason[] = [];
  const user = ctx.users.find((u) => u.id === userId);
  const book = ctx.books.find((b) => b.id === bookId);

  if (!user) reasons.push({ code: "user_not_found", message: "Member not found." });
  if (!book) reasons.push({ code: "book_not_found", message: "Book not found." });
  if (!user || !book) return { eligible: false, reasons };

  if (user.status === "suspended") {
    reasons.push({ code: "suspended", message: `${user.name}'s membership is suspended.` });
  }

  const material = bookMaterial(book);
  const rule = policyFor(ctx.settings, user, material);
  if (rule.max === 0) {
    reasons.push({
      code: "not_lendable",
      message: material === "departmental" ? "Departmental library books are for use in the library only." : `${user.tier === "Student" ? "Students" : "Staff"} can't take out ${material === "book_bank" ? "book bank" : "this kind of"} books.`,
    });
  } else {
    // Books already set aside for pickup count towards the limit, too
    const bookOf = (id: string) => ctx.books.find((b) => b.id === id);
    const sameKind = (id: string) => bookMaterial(bookOf(id) ?? { material: "text" }) === material;
    const holds = ctx.reservations.filter((r) => r.userId === userId && r.status === "ready" && r.bookId !== bookId && sameKind(r.bookId)).length;
    const activeCount = getActiveLoans(ctx.loans, { userId }).filter((l) => sameKind(l.bookId)).length + holds;
    if (activeCount >= rule.max) {
      reasons.push({
        code: "type_limit",
        message: `Limit reached: ${activeCount} of ${rule.max} ${material === "text" ? "text books" : material === "book_bank" ? "book bank books" : material === "reference" ? "reference books" : "items of this kind"} (counting items waiting for pickup).`,
      });
    }
  }

  const pending = getPendingFineTotal(ctx.fines, userId);
  if (pending >= ctx.settings.fineBlockThreshold && pending > 0) {
    reasons.push({
      code: "fines_blocked",
      message: `Unpaid fines of ${formatMoney(pending)} meet or exceed the ${formatMoney(ctx.settings.fineBlockThreshold)} limit.`,
    });
  }

  if (getActiveLoans(ctx.loans, { userId, bookId }).length > 0) {
    reasons.push({ code: "already_borrowed", message: "This member already has this book on loan." });
  }

  const hasReadyHold = ctx.reservations.some(
    (r) => r.bookId === bookId && r.userId === userId && r.status === "ready"
  );
  const copiesAvailable = hasReadyHold ? book.availableCopies > 0 : getFreeCopies(book, ctx.reservations) > 0;
  if (!copiesAvailable) {
    reasons.push({ code: "no_copies", message: `No copies of "${book.title}" are available.` });
  }

  return reasons.length ? { eligible: false, reasons } : { eligible: true };
}

/* ------------------------------------------------------------------ */
/* Renewals                                                            */
/* ------------------------------------------------------------------ */

export function checkRenewal(
  ctx: RulesContext,
  loan: Loan,
  now: Date = new Date()
): RenewalCheck {
  if (loan.returnedAt) return { allowed: false, reason: "This book has already been returned." };

  const user = ctx.users.find((u) => u.id === loan.userId);
  if (user?.status === "suspended") {
    return { allowed: false, reason: "Renewals are disabled while the membership is suspended." };
  }
  if (getDaysOverdue(loan, now) > 0) {
    return { allowed: false, reason: "Overdue books can't be renewed. Please return it." };
  }
  const book = ctx.books.find((b) => b.id === loan.bookId);
  if (user && book && !policyFor(ctx.settings, user, bookMaterial(book)).renewable) {
    return { allowed: false, reason: "This kind of item can't be renewed." };
  }
  if (loan.renewalCount >= ctx.settings.maxRenewals) {
    return {
      allowed: false,
      reason: `Maximum renewals reached (${loan.renewalCount} of ${ctx.settings.maxRenewals}).`,
    };
  }
  const othersWaiting = ctx.reservations.some(
    (r) =>
      r.bookId === loan.bookId &&
      r.userId !== loan.userId &&
      (r.status === "waiting" || r.status === "ready")
  );
  if (othersWaiting) {
    return { allowed: false, reason: "Another member is waiting for this book." };
  }
  return { allowed: true };
}

/* ------------------------------------------------------------------ */
/* Waitlist estimates                                                  */
/* ------------------------------------------------------------------ */

/**
 * Estimates when a waiting member gets a copy: the Nth person in line gets the
 * Nth copy to come back, so we look at the Nth earliest due date among active loans.
 */
const typicalLoanDays = (settings: LibrarySettings) => settings.policies.find((p) => p.group === "student" && p.material === "text")?.days || 10;

export function estimateWait(
  reservation: Reservation,
  ctx: Pick<RulesContext, "loans" | "reservations" | "settings">,
  now: Date = new Date()
): WaitEstimate {
  if (reservation.status === "ready") {
    return { position: 0, estimatedDate: now.toISOString(), estimatedDays: 0 };
  }
  const waiting = getWaitingQueue(ctx.reservations, reservation.bookId);
  const idx = waiting.findIndex((r) => r.id === reservation.id);
  if (idx === -1) return { position: 0, estimatedDate: null, estimatedDays: null };
  const position = idx + 1;

  const dueDates = getActiveLoans(ctx.loans, { bookId: reservation.bookId })
    .map((l) => l.dueAt)
    .sort();

  let target: string;
  if (dueDates[position - 1]) {
    target = dueDates[position - 1];
  } else if (dueDates.length > 0) {
    const extra = position - dueDates.length;
    target = addDays(dueDates[dueDates.length - 1], extra * typicalLoanDays(ctx.settings));
  } else {
    target = addDays(now, position * typicalLoanDays(ctx.settings));
  }
  const days = Math.max(0, calendarDaysBetween(now, target));
  return { position, estimatedDate: target, estimatedDays: days };
}

/* ------------------------------------------------------------------ */
/* Member code                                                         */
/* ------------------------------------------------------------------ */

export function nextMemberCode(users: User[], now: Date = new Date()): string {
  const max = users.reduce((m, u) => {
    const n = parseInt(u.memberCode.split("-").pop() ?? "0", 10);
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 0);
  return `MIT-${now.getFullYear()}-${String(max + 1).padStart(4, "0")}`;
}

/* ------------------------------------------------------------------ */
/* System notifications                                                */
/* ------------------------------------------------------------------ */

/**
 * Returns ONLY notifications that don't exist yet (deduped by dedupeKey):
 * due-soon, overdue and hold-ready alerts for members.
 */
export function buildSystemNotifications(
  ctx: Pick<RulesContext, "books" | "loans" | "reservations" | "settings">,
  existing: AppNotification[],
  now: Date = new Date()
): AppNotification[] {
  const seen = new Set(existing.map((n) => n.dedupeKey).filter(Boolean) as string[]);
  const out: AppNotification[] = [];
  const titleOf = (id: string) => ctx.books.find((b) => b.id === id)?.title ?? "a book";

  const push = (n: Omit<AppNotification, "id" | "createdAt" | "read">) => {
    if (n.dedupeKey && seen.has(n.dedupeKey)) return;
    if (n.dedupeKey) seen.add(n.dedupeKey);
    out.push({ ...n, id: createId("n"), createdAt: now.toISOString(), read: false });
  };

  for (const loan of getActiveLoans(ctx.loans)) {
    const left = daysUntilDue(loan, now);
    const title = titleOf(loan.bookId);
    if (left < 0) {
      push({
        userId: loan.userId,
        type: "overdue",
        title: "Book overdue",
        message: `"${title}" was due ${-left} day${-left === 1 ? "" : "s"} ago. A late fee of ${formatMoney(ctx.settings.dailyLateFee)} a day applies.`,
        bookId: loan.bookId,
        dedupeKey: `overdue:${loan.id}`,
      });
    } else if (left <= DUE_SOON_DAYS) {
      push({
        userId: loan.userId,
        type: "due_soon",
        title: left === 0 ? "Due today" : "Due soon",
        message:
          left === 0
            ? `"${title}" is due today.`
            : `"${title}" is due in ${left} day${left === 1 ? "" : "s"}.`,
        bookId: loan.bookId,
        dedupeKey: `due-soon:${loan.id}:${loan.renewalCount}`,
      });
    }
  }

  for (const r of ctx.reservations.filter((x) => x.status === "ready")) {
    push({
      userId: r.userId,
      type: "hold_ready",
      title: "Your hold is ready",
      message: `"${titleOf(r.bookId)}" is set aside for you at the library desk${
        r.holdExpiresAt ? ` until ${new Date(r.holdExpiresAt).toLocaleDateString()}` : ""
      }.`,
      bookId: r.bookId,
      dedupeKey: `hold-ready:${r.id}`,
    });
  }
  return out;
}
