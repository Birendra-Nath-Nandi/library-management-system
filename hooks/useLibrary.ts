"use client";

/**
 * hooks/useLibrary.ts
 * The service layer UI components talk to. Reads come from the store (the server's scoped copy of the
 * library); writes are async calls to the server.
 */
import { policyFor } from "@/lib/policy";
import { useEffect, useMemo, useState } from "react";
import { queryCatalog, withMeta } from "@/lib/catalog";
import {
  checkLoanEligibility,
  checkRenewal,
  estimateWait,
  getActiveLoans,
  getAccruingFine,
  getDaysOverdue,
  getLoanProgress,
  getLoanStatus,
  getPendingFineTotal,
  daysUntilDue,
  resolveBookAction,
  round2,
  type RulesContext,
} from "@/lib/rules";
import { useLibraryStore, type LibraryActions } from "@/store/useLibraryStore";
import {
  DEFAULT_CATALOG_FILTERS,
  type Book,
  type BookWithMeta,
  type CatalogFilters,
  type Fine,
  type Loan,
  type LoanStatus,
  type RenewalCheck,
  type Reservation,
  type Review,
  type User,
  type WaitEstimate,
} from "@/types/library";

/* ------------------------------------------------------------------ */
/* Bootstrap & time                                                    */
/* ------------------------------------------------------------------ */

/**
 * Call ONCE in the root client layout. Loads the library from the server, then keeps it fresh
 * (every minute, and whenever the tab becomes visible). Returns `hydrated` so pages can show skeletons.
 */
export function useLibraryBootstrap(syncEveryMs = 60_000): boolean {
  const hydrated = useLibraryStore((s) => s.hydrated);
  const refresh = useLibraryStore((s) => s.refresh);

  // First load
  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Stay current: poll, and refresh when the tab comes back into view
  useEffect(() => {
    if (!hydrated) return;
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, syncEveryMs);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [hydrated, refresh, syncEveryMs]);

  return hydrated;
}

export function useHydrated(): boolean {
  return useLibraryStore((s) => s.hydrated);
}

/** Re-renders on an interval so countdowns / progress bars stay current. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** All store actions. They are stable references, so this never causes re-renders. */
export function useLibraryActions(): LibraryActions {
  return useMemo(() => useLibraryStore.getState(), []);
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

export function useAuth() {
  const users = useLibraryStore((s) => s.users);
  const currentUserId = useLibraryStore((s) => s.currentUserId);
  const hydrated = useLibraryStore((s) => s.hydrated);
  const login = useLibraryStore((s) => s.login);
  const logout = useLibraryStore((s) => s.logout);
  const switchRole = useLibraryStore((s) => s.switchRole);
  const demoMode = useLibraryStore((s) => s.demoMode);
  const mustChangePassword = useLibraryStore((s) => s.mustChangePassword);

  const user: User | null = useMemo(
    () => users.find((u) => u.id === currentUserId) ?? null,
    [users, currentUserId]
  );

  return {
    user,
    role: user?.role ?? null,
    isAuthenticated: !!user,
    isAdmin: user?.role === "admin",
    /** false until localStorage has been read; guard redirects with this to avoid flashes */
    ready: hydrated,
    demoMode,
    mustChangePassword,
    login,
    logout,
    switchRole,
  };
}

/** All non-admin accounts (librarian directory, command palette search). */
export function useMembers(): User[] {
  const users = useLibraryStore((s) => s.users);
  return useMemo(() => users.filter((u) => u.role === "member"), [users]);
}

export function useSettings() {
  const settings = useLibraryStore((s) => s.settings);
  const updateSettings = useLibraryStore((s) => s.updateSettings);
  return { settings, updateSettings };
}

/* ------------------------------------------------------------------ */
/* Catalog                                                             */
/* ------------------------------------------------------------------ */

export function useBooksWithMeta(): BookWithMeta[] {
  const books = useLibraryStore((s) => s.books);
  const reviews = useLibraryStore((s) => s.reviews);
  const reservations = useLibraryStore((s) => s.reservations);
  return useMemo(() => withMeta(books, reviews, reservations), [books, reviews, reservations]);
}

export function useCatalog(filters: Partial<CatalogFilters> = {}) {
  const all = useBooksWithMeta();
  const merged: CatalogFilters = { ...DEFAULT_CATALOG_FILTERS, ...filters };
  const key = JSON.stringify(merged);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const results = useMemo(() => queryCatalog(all, merged), [all, key]);
  const years = useMemo(() => {
    const ys = all.map((b) => b.publicationYear).filter((y) => y > 1000); // 0 means "year not recorded"
    return ys.length ? { min: Math.min(...ys), max: Math.max(...ys) } : { min: 1900, max: new Date().getFullYear() };
  }, [all]);
  return { books: results, total: all.length, years };
}

export interface BookDetails {
  book: BookWithMeta;
  reviews: (Review & { userName: string; avatarUrl: string })[];
  action: ReturnType<typeof resolveBookAction> | null;
  isWishlisted: boolean;
  /** Why the current member can't borrow right now (suspended, fines, limit...) */
  blockedReason: string | null;
  /** When the copy being held for this member lapses, if there is a ready hold */
  holdExpiresAt: string | null;
  /** The member's active reservation on this book, if any */
  myReservationId: string | null;
}

export function useBookDetails(bookId: string | null): BookDetails | null {
  const books = useBooksWithMeta();
  const reviews = useLibraryStore((s) => s.reviews);
  const users = useLibraryStore((s) => s.users);
  const loans = useLibraryStore((s) => s.loans);
  const reservations = useLibraryStore((s) => s.reservations);
  const fines = useLibraryStore((s) => s.fines);
  const settings = useLibraryStore((s) => s.settings);
  const wishlist = useLibraryStore((s) => s.wishlist);
  const currentUserId = useLibraryStore((s) => s.currentUserId);

  return useMemo(() => {
    if (!bookId) return null;
    const book = books.find((b) => b.id === bookId);
    if (!book) return null;

    const bookReviews = reviews
      .filter((r) => r.bookId === bookId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => {
        const u = users.find((x) => x.id === r.userId);
        return { ...r, userName: u?.name ?? "Former member", avatarUrl: u?.avatarUrl ?? "" };
      });

    const me = users.find((u) => u.id === currentUserId);
    const action = me && me.role === "member" ? (policyFor(settings, me, book.material).max === 0 ? ({ kind: "read_only" } as const) : resolveBookAction(book, me.id, { loans, reservations })) : null;

    let blockedReason: string | null = null;
    if (me && me.role === "member" && action && action.kind === "borrow") {
      const ctx: RulesContext = { users, books, loans, reservations, fines, settings };
      const eligibility = checkLoanEligibility(ctx, me.id, bookId);
      if (!eligibility.eligible) blockedReason = eligibility.reasons[0].message;
    }

    const mine = me
      ? reservations.find((r) => r.bookId === bookId && r.userId === me.id && (r.status === "ready" || r.status === "waiting"))
      : undefined;

    return {
      book,
      reviews: bookReviews,
      action,
      isWishlisted: !!me && wishlist.some((w) => w.userId === me.id && w.bookId === bookId),
      blockedReason,
      holdExpiresAt: mine?.status === "ready" ? mine.holdExpiresAt : null,
      myReservationId: mine?.id ?? null,
    };
  }, [bookId, books, reviews, users, loans, reservations, fines, settings, wishlist, currentUserId]);
}

/** Ids of the signed-in member's saved ("Want to Read") books. */
export function useWishlistIds(): Set<string> {
  const wishlist = useLibraryStore((s) => s.wishlist);
  const currentUserId = useLibraryStore((s) => s.currentUserId);
  return useMemo(
    () => new Set(wishlist.filter((w) => w.userId === currentUserId).map((w) => w.bookId)),
    [wishlist, currentUserId]
  );
}

/* ------------------------------------------------------------------ */
/* Member portal                                                       */
/* ------------------------------------------------------------------ */

export interface ActiveLoanView {
  loan: Loan;
  book: Book;
  status: Exclude<LoanStatus, "returned">;
  progress: number;
  daysLeft: number;
  daysOverdue: number;
  accruingFine: number;
  renewal: RenewalCheck;
}

export interface ReservationView {
  reservation: Reservation;
  book: Book;
  estimate: WaitEstimate;
}

export interface HistoryView {
  loan: Loan;
  book: Book;
  fine: Fine | null;
  review: Review | null;
}

export function useMemberPortal(userId?: string) {
  const users = useLibraryStore((s) => s.users);
  const books = useLibraryStore((s) => s.books);
  const loans = useLibraryStore((s) => s.loans);
  const reservations = useLibraryStore((s) => s.reservations);
  const fines = useLibraryStore((s) => s.fines);
  const reviews = useLibraryStore((s) => s.reviews);
  const wishlist = useLibraryStore((s) => s.wishlist);
  const notifications = useLibraryStore((s) => s.notifications);
  const settings = useLibraryStore((s) => s.settings);
  const currentUserId = useLibraryStore((s) => s.currentUserId);
  const now = useNow();

  const id = userId ?? currentUserId;

  return useMemo(() => {
    const user = users.find((u) => u.id === id) ?? null;
    const ctx: RulesContext = { users, books, loans, reservations, fines, settings };
    const bookOf = (bid: string) => books.find((b) => b.id === bid);

    const activeLoans: ActiveLoanView[] = getActiveLoans(loans, { userId: id ?? "__none__" })
      .map((loan) => {
        const book = bookOf(loan.bookId);
        if (!book) return null;
        const overdue = getDaysOverdue(loan, now);
        return {
          loan,
          book,
          status: getLoanStatus(loan, now) as "active" | "overdue",
          progress: getLoanProgress(loan, now),
          daysLeft: daysUntilDue(loan, now),
          daysOverdue: overdue,
          accruingFine: getAccruingFine(loan, settings, now),
          renewal: checkRenewal(ctx, loan, now),
        };
      })
      .filter((v): v is ActiveLoanView => v !== null)
      .sort((a, b) => a.loan.dueAt.localeCompare(b.loan.dueAt));

    const queue: ReservationView[] = reservations
      .filter((r) => r.userId === id && (r.status === "waiting" || r.status === "ready"))
      .map((reservation) => {
        const book = bookOf(reservation.bookId);
        return book ? { reservation, book, estimate: estimateWait(reservation, ctx, now) } : null;
      })
      .filter((v): v is ReservationView => v !== null)
      .sort((a, b) => (a.estimate.position ?? 0) - (b.estimate.position ?? 0));

    const history: HistoryView[] = loans
      .filter((l) => l.userId === id && l.returnedAt)
      .sort((a, b) => (b.returnedAt ?? "").localeCompare(a.returnedAt ?? ""))
      .map((loan) => {
        const book = bookOf(loan.bookId);
        if (!book) return null;
        return {
          loan,
          book,
          fine: fines.find((f) => f.loanId === loan.id) ?? null,
          review: reviews.find((r) => r.userId === id && r.bookId === loan.bookId) ?? null,
        };
      })
      .filter((v): v is HistoryView => v !== null);

    const wanted = wishlist
      .filter((w) => w.userId === id)
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
      .map((w) => ({ entry: w, book: bookOf(w.bookId) }))
      .filter((v): v is { entry: typeof v.entry; book: Book } => !!v.book);

    const myNotifications = notifications
      .filter((n) => n.userId === id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const myFines = fines.filter((f) => f.userId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const year = now.getFullYear();
    const readThisYear = loans.filter(
      (l) => l.userId === id && l.returnedAt && new Date(l.returnedAt).getFullYear() === year
    ).length;
    const goal = user?.annualReadingGoal ?? 0;
    const nextDue = activeLoans[0] ?? null;

    return {
      user,
      activeLoans,
      queue,
      history,
      wanted,
      notifications: myNotifications,
      unreadCount: myNotifications.filter((n) => !n.read).length,
      fines: myFines,
      kpis: {
        activeLoanCount: activeLoans.length,
        maxBooks: user ? policyFor(settings, user, "text").max : 3,
        nextDue: nextDue ? { loan: nextDue.loan, book: nextDue.book, daysLeft: nextDue.daysLeft } : null,
        unpaidFines: id ? getPendingFineTotal(fines, id) : 0,
        accruingFines: round2(activeLoans.reduce((s, l) => s + l.accruingFine, 0)),
        readThisYear,
        goal,
        goalPercent: goal > 0 ? Math.min(100, Math.round((readThisYear / goal) * 100)) : 0,
      },
    };
  }, [id, users, books, loans, reservations, fines, reviews, wishlist, notifications, settings, now]);
}

/** Lightweight selector for the bell icon in the header (works for either role). */
export function useNotifications() {
  const currentUserId = useLibraryStore((s) => s.currentUserId);
  const notifications = useLibraryStore((s) => s.notifications);
  const markNotificationRead = useLibraryStore((s) => s.markNotificationRead);
  const markAllNotificationsRead = useLibraryStore((s) => s.markAllNotificationsRead);
  const clearNotifications = useLibraryStore((s) => s.clearNotifications);

  const mine = useMemo(
    () =>
      notifications
        .filter((n) => n.userId === currentUserId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [notifications, currentUserId]
  );

  return {
    notifications: mine,
    unreadCount: mine.filter((n) => !n.read).length,
    markRead: markNotificationRead,
    markAllRead: () => currentUserId && markAllNotificationsRead(currentUserId),
    clearAll: () => currentUserId && clearNotifications(currentUserId),
  };
}
