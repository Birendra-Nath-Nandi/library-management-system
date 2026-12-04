"use client";

/**
 * hooks/useAdmin.ts
 * Read-models for the librarian portal. Same rule as useLibrary.ts: components never touch the store directly.
 */
import { useMemo } from "react";
import { format, startOfMonth, subMonths } from "date-fns";
import { bookCourses, getDepartment } from "@/lib/academics";
import { checkLoanEligibility, getAccruingFine, getDaysOverdue, getLoanStatus, getPendingFineTotal } from "@/lib/rules";
import { useLibraryStore } from "@/store/useLibraryStore";
import type { ActivityEntry, Book, EligibilityResult, Fine, Loan, Reservation, User } from "@/types/library";

export interface DeskLoan {
  loan: Loan;
  book: Book;
  member: User;
  status: "active" | "overdue";
  daysOverdue: number;
  /** Fine that would be recorded if the book came back right now */
  fineIfReturned: number;
}

export interface DeskPickup {
  reservation: Reservation;
  book: Book;
  member: User;
  /** Why the librarian can't hand it over (limits, fines, suspended), or null */
  expired: boolean;
}

export interface DeskFine {
  fine: Fine;
  member: User;
  book: Book | null;
}

/** Everything the circulation desk works from. */
export function useDesk() {
  const books = useLibraryStore((s) => s.books);
  const users = useLibraryStore((s) => s.users);
  const loans = useLibraryStore((s) => s.loans);
  const reservations = useLibraryStore((s) => s.reservations);
  const fines = useLibraryStore((s) => s.fines);
  const settings = useLibraryStore((s) => s.settings);

  return useMemo(() => {
    const now = new Date();
    const bookOf = (id: string) => books.find((b) => b.id === id);
    const userOf = (id: string) => users.find((u) => u.id === id);

    const activeLoans: DeskLoan[] = [];
    for (const loan of loans) {
      if (loan.returnedAt) continue;
      const book = bookOf(loan.bookId);
      const member = userOf(loan.userId);
      if (!book || !member) continue;
      const status = getLoanStatus(loan, now) === "overdue" ? "overdue" : "active";
      activeLoans.push({
        loan,
        book,
        member,
        status,
        daysOverdue: getDaysOverdue(loan, now),
        fineIfReturned: getAccruingFine(loan, settings, now),
      });
    }
    // Overdue first, then return requests, then by due date
    activeLoans.sort(
      (a, b) =>
        Number(b.status === "overdue") - Number(a.status === "overdue") ||
        Number(!!b.loan.returnRequestedAt) - Number(!!a.loan.returnRequestedAt) ||
        a.loan.dueAt.localeCompare(b.loan.dueAt)
    );

    const pickups: DeskPickup[] = [];
    for (const r of reservations) {
      if (r.status !== "ready") continue;
      const book = bookOf(r.bookId);
      const member = userOf(r.userId);
      if (!book || !member) continue;
      pickups.push({ reservation: r, book, member, expired: !!r.holdExpiresAt && new Date(r.holdExpiresAt) < now });
    }
    pickups.sort((a, b) => (a.reservation.holdExpiresAt ?? "").localeCompare(b.reservation.holdExpiresAt ?? ""));

    const pendingFines: DeskFine[] = [];
    const settledFines: DeskFine[] = [];
    for (const fine of fines) {
      const member = userOf(fine.userId);
      if (!member) continue;
      const row = { fine, member, book: fine.bookId ? bookOf(fine.bookId) ?? null : null };
      (fine.status === "pending" ? pendingFines : settledFines).push(row);
    }
    pendingFines.sort((a, b) => b.fine.createdAt.localeCompare(a.fine.createdAt));
    settledFines.sort((a, b) => (b.fine.resolvedAt ?? "").localeCompare(a.fine.resolvedAt ?? ""));

    return { activeLoans, pickups, pendingFines, settledFines };
  }, [books, users, loans, reservations, fines, settings]);
}

export interface MemberRow {
  user: User;
  activeLoans: number;
  overdue: number;
  pickups: number;
  unpaidFines: number;
  totalBorrowed: number;
}

export function useMemberRows(): MemberRow[] {
  const users = useLibraryStore((s) => s.users);
  const loans = useLibraryStore((s) => s.loans);
  const reservations = useLibraryStore((s) => s.reservations);
  const fines = useLibraryStore((s) => s.fines);
  return useMemo(() => {
    const now = new Date();
    const stat = new Map<string, { total: number; active: number; overdue: number; pickups: number; owed: number }>();
    const of = (id: string) => {
      let v = stat.get(id);
      if (!v) stat.set(id, (v = { total: 0, active: 0, overdue: 0, pickups: 0, owed: 0 }));
      return v;
    };
    for (const l of loans) {
      const v = of(l.userId);
      v.total++;
      if (!l.returnedAt) {
        v.active++;
        if (getLoanStatus(l, now) === "overdue") v.overdue++;
      }
    }
    for (const r of reservations) if (r.status === "ready") of(r.userId).pickups++;
    for (const f of fines) if (f.status === "pending") of(f.userId).owed += f.amount;
    return users
      .filter((u) => u.role === "member")
      .map((user) => {
        const v = of(user.id);
        return { user, activeLoans: v.active, overdue: v.overdue, pickups: v.pickups, unpaidFines: v.owed, totalBorrowed: v.total };
      });
  }, [users, loans, reservations, fines]);
}

export interface Overview {
  kpis: {
    titles: number;
    copies: number;
    onLoan: number;
    overdue: number;
    pickups: number;
    returnRequests: number;
    activeMembers: number;
    suspendedMembers: number;
    unpaidFines: number;
    accruingFines: number;
    collectedThisMonth: number;
  };
  months: { label: string; issued: number; returned: number }[];
  departments: { name: string; loans: number }[];
  topBooks: { book: Book; loans: number }[];
  recent: ActivityEntry[];
}

export function useOverview(): Overview {
  const books = useLibraryStore((s) => s.books);
  const users = useLibraryStore((s) => s.users);
  const loans = useLibraryStore((s) => s.loans);
  const reservations = useLibraryStore((s) => s.reservations);
  const fines = useLibraryStore((s) => s.fines);
  const settings = useLibraryStore((s) => s.settings);
  const activity = useLibraryStore((s) => s.activity);

  return useMemo(() => {
    const now = new Date();
    const active = loans.filter((l) => !l.returnedAt);
    const members = users.filter((u) => u.role === "member");

    const monthStarts = Array.from({ length: 6 }, (_, i) => startOfMonth(subMonths(now, 5 - i)));
    const months = monthStarts.map((start, i) => {
      const end = monthStarts[i + 1] ?? new Date(start.getFullYear(), start.getMonth() + 1, 1);
      const within = (iso: string | null) => !!iso && new Date(iso) >= start && new Date(iso) < end;
      return {
        label: format(start, "MMM"),
        issued: loans.filter((l) => within(l.issuedAt)).length,
        returned: loans.filter((l) => within(l.returnedAt)).length,
      };
    });

    const deptCount = new Map<string, number>();
    const perBook = new Map<string, number>();
    for (const l of loans) {
      perBook.set(l.bookId, (perBook.get(l.bookId) ?? 0) + 1);
      const book = books.find((b) => b.id === l.bookId);
      if (!book) continue;
      const courses = bookCourses(book);
      const names = courses.length
        ? Array.from(new Set(courses.flatMap((c) => c.departments)))
        : ["Out-of-course"];
      for (const n of names) deptCount.set(n, (deptCount.get(n) ?? 0) + 1);
    }

    const monthStart = startOfMonth(now);
    return {
      kpis: {
        titles: books.length,
        copies: books.reduce((s, b) => s + b.totalCopies, 0),
        onLoan: active.length,
        overdue: active.filter((l) => getLoanStatus(l, now) === "overdue").length,
        pickups: reservations.filter((r) => r.status === "ready").length,
        returnRequests: active.filter((l) => l.returnRequestedAt).length,
        activeMembers: members.filter((u) => u.status === "active").length,
        suspendedMembers: members.filter((u) => u.status === "suspended").length,
        unpaidFines: fines.filter((f) => f.status === "pending").reduce((s, f) => s + f.amount, 0),
        accruingFines: active.reduce((s, l) => s + getAccruingFine(l, settings, now), 0),
        collectedThisMonth: fines
          .filter((f) => f.status === "paid" && f.resolvedAt && new Date(f.resolvedAt) >= monthStart)
          .reduce((s, f) => s + f.amount, 0),
      },
      months,
      departments: Array.from(deptCount, ([name, count]) => ({ name, loans: count })).sort((a, b) => b.loans - a.loans),
      topBooks: Array.from(perBook, ([id, count]) => ({ book: books.find((b) => b.id === id), loans: count }))
        .filter((x): x is { book: Book; loans: number } => !!x.book)
        .sort((a, b) => b.loans - a.loans || a.book.title.localeCompare(b.book.title))
        .slice(0, 5),
      recent: activity.slice(0, 8),
    };
  }, [books, users, loans, reservations, fines, settings, activity]);
}

/** Can this member be handed this book right now? Used to explain a blocked issue before the librarian clicks. */
export function useEligibility(userId: string | null, bookId: string | null): EligibilityResult | null {
  const users = useLibraryStore((s) => s.users);
  const books = useLibraryStore((s) => s.books);
  const loans = useLibraryStore((s) => s.loans);
  const reservations = useLibraryStore((s) => s.reservations);
  const fines = useLibraryStore((s) => s.fines);
  const settings = useLibraryStore((s) => s.settings);
  return useMemo(
    () => (userId && bookId ? checkLoanEligibility({ users, books, loans, reservations, fines, settings }, userId, bookId) : null),
    [userId, bookId, users, books, loans, reservations, fines, settings]
  );
}
