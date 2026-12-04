/**
 * server/scope.ts
 * Decides what each signed-in person is allowed to see. The browser only ever receives the result.
 *
 *  - Librarians get the whole library.
 *  - Members get the catalog, reviews and settings, their own records, and just enough of everyone else's
 *    loans and reservations (with the member replaced by an anonymous id) to show "2 copies free" and
 *    "you're #3 in line". No other member's name, email, fines or history leaves the server.
 */
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { avatarFor } from "@/lib/avatar";
import type { LibraryData, User } from "@/types/library";

export type ClientData = LibraryData;

const stub = (id: string, name: string, avatarUrl: string, gender: User["gender"]): User => ({
  id, name, avatarUrl, gender, staffRole: null, leftAt: null,
  memberCode: "", email: "", role: "member", tier: "Student", department: null, semester: null,
  rollNo: "", regNo: "", status: "active", phone: "", joinedAt: "", annualReadingGoal: 1,
});

/** Default avatars are rebuilt in the browser from name and gender, so they are not sent (about 450 bytes each). */
const slim = (u: User): User => (u.avatarUrl === avatarFor(u.name, u.gender) ? { ...u, avatarUrl: "" } : u);

export function scopeFor(data: LibraryData, userId: string): ClientData {
  const me = data.users.find((u) => u.id === userId);
  if (!me) return emptyData();
  if (me.role === "admin") return { ...data, users: data.users.map(slim), notifications: data.notifications.filter((n) => n.userId === userId), copies: [], currentUserId: userId };

  // The same person always gets the same anonymous id, so a small update doesn't renumber everyone
  const anon = new Map<string, string>();
  const mask = (id: string) => {
    if (id === userId) return id;
    let a = anon.get(id);
    if (!a) {
      let h = 2166136261;
      for (const ch of `${userId}|${id}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
      a = `anon-${h.toString(36)}`;
      anon.set(id, a);
    }
    return a;
  };

  const reviewers = new Set(data.reviews.map((r) => r.userId));
  const users = data.users
    .filter((u) => u.id === userId || reviewers.has(u.id))
    .map((u) => (u.id === userId ? slim(u) : stub(u.id, u.name, u.avatarUrl === avatarFor(u.name, u.gender) ? "" : u.avatarUrl, u.gender)));

  return {
    users,
    books: data.books,
    copies: [],
    reviews: data.reviews,
    settings: data.settings,
    loans: data.loans
      .filter((l) => l.userId === userId || l.returnedAt === null)
      .map((l) => (l.userId === userId ? l : { ...l, userId: mask(l.userId), returnRequestedAt: null })),
    reservations: data.reservations
      .filter((r) => r.userId === userId || r.status === "waiting" || r.status === "ready")
      .map((r) => (r.userId === userId ? r : { ...r, userId: mask(r.userId) })),
    fines: data.fines.filter((f) => f.userId === userId),
    wishlist: data.wishlist.filter((w) => w.userId === userId),
    notifications: data.notifications.filter((n) => n.userId === userId),
    activity: [],
    currentUserId: userId,
  };
}

export function emptyData(): ClientData {
  return {
    users: [], books: [], copies: [], loans: [], reservations: [], fines: [], reviews: [], wishlist: [], notifications: [], activity: [],
    settings: DEFAULT_SETTINGS,
    currentUserId: null,
  };
}
