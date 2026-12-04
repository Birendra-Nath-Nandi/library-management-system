/**
 * data/seed.ts
 * The demo library, generated the same way every time (a fixed random seed) and dated relative to "now".
 *
 *  - data/demo/people.ts   students (current, past batches, left), faculty and the two librarians
 *  - data/demo/catalog.ts  3,636 titles and their physical copies
 *  - data/demo/history.ts  three years of visits, loans, fines, waiting lists and reviews
 *
 * Names, birth dates and phone numbers are invented. The librarians' names and e-mail addresses are the library's own.
 */
import { HOLIDAYS } from "@/data/demo/calendar";
import { buildCatalog } from "@/data/demo/catalog";
import { simulate } from "@/data/demo/history";
import { buildPeople } from "@/data/demo/people";
import { mulberry32 } from "@/data/demo/rng";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { formatMoney } from "@/lib/format";
import { createId } from "@/lib/id";
import { syncCounts } from "@/lib/engine/copies";
import { addDays, buildSystemNotifications } from "@/lib/rules";
import type { VisitRow } from "@/server/db/repo";
import type { ActivityEntry, AppNotification, LibraryData } from "@/types/library";

export interface DemoLibrary {
  data: LibraryData;
  /** Sign-in password per user id (hashed before storage) */
  passwords: Record<string, string>;
  /** Reading-room check-ins (kept in their own table) */
  visits: VisitRow[];
}

export function generateDemo(now: Date = new Date()): DemoLibrary {
  const rand = mulberry32(158001);
  const settings = { ...DEFAULT_SETTINGS, holidays: HOLIDAYS };
  const people = buildPeople(now, rand);
  const cat = buildCatalog(now, rand);
  const h = simulate(now, rand, people, cat, settings);

  const books = syncCounts(cat.books, h.copies);
  const users = h.users;
  const name = (id: string) => users.find((u) => u.id === id)?.name ?? "Unknown";
  const title = new Map(books.map((b) => [b.id, b.title]));
  const userName = new Map(users.map((u) => [u.id, u.name]));
  void name;

  const live = new Set(users.filter((u) => u.status === "active" || u.status === "suspended").map((u) => u.id));
  const openLoans = h.loans.filter((l) => !l.returnedAt);
  const openRes = h.reservations.filter((r) => r.status === "waiting" || r.status === "ready");

  // Alerts for what is due or overdue right now, plus a note for blocked members
  const generated = buildSystemNotifications({ books, loans: openLoans, reservations: openRes, settings }, [], now).filter((n) => live.has(n.userId));
  const extra: AppNotification[] = [
    { id: createId("n"), userId: "u-s001", type: "info", title: "Welcome back", message: "Your MIT Central Library membership is active. Collect reserved books at the library desk.", createdAt: addDays(now, -20), read: true },
    ...users.filter((u) => u.status === "suspended").map<AppNotification>((u) => ({
      id: createId("n"), userId: u.id, type: "fine", title: "Account blocked", message: `Your unpaid fines have reached the borrowing limit of ${formatMoney(settings.fineBlockThreshold)}.`, createdAt: addDays(now, -9), read: false,
    })),
  ];
  const notifications = [...generated, ...extra].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // Recent desk activity: the last few weeks of issues, returns and fines collected
  const cutoff = addDays(now, -21);
  const activity: ActivityEntry[] = [];
  for (const l of h.loans) {
    const who = userName.get(l.userId) ?? "Unknown";
    if (l.issuedAt > cutoff) activity.push({ id: createId("act"), type: "loan_issued", message: `${who} borrowed "${title.get(l.bookId)}"`, createdAt: l.issuedAt, actorId: l.issuedById });
    if (l.returnedAt && l.returnedAt > cutoff) activity.push({ id: createId("act"), type: "loan_returned", message: `${who} returned "${title.get(l.bookId)}"`, createdAt: l.returnedAt, actorId: l.issuedById });
  }
  for (const f of h.fines) {
    if (f.status === "paid" && f.resolvedAt && f.resolvedAt > cutoff) activity.push({ id: createId("act"), type: "fine_collected", message: `Collected ${formatMoney(f.amount)} fine from ${userName.get(f.userId)}`, createdAt: f.resolvedAt, actorId: "u-admin" });
  }
  activity.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    data: { users, books, copies: h.copies, loans: h.loans, reservations: h.reservations, fines: h.fines, reviews: h.reviews, wishlist: h.wishlist, notifications, activity: activity.slice(0, 300), settings, currentUserId: null },
    passwords: people.passwords,
    visits: h.visits,
  };
}

export const createSeedData = (now: Date = new Date()): LibraryData => generateDemo(now).data;
