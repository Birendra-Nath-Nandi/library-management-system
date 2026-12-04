/**
 * data/demo/history.ts
 * Three years of library activity, simulated one open day at a time.
 *
 * Every member visits, borrows and returns on their own habits; busy and quiet times of the year follow the
 * college calendar; books have a limited number of copies, so some run out and readers join waiting lists.
 * Everything that comes out (loans, copies, fines, reservations) is consistent with the library's rules.
 */
import { dayWeight, pickHour } from "@/data/demo/calendar";
import type { Catalog } from "@/data/demo/catalog";
import type { People, Person } from "@/data/demo/people";
import { between, chance, normal, poisson, pick, type Rand, weightedPick } from "@/data/demo/rng";
import { currentSemester } from "@/lib/makaut";
import { dueDate, isOpenDay, nextOpenDay, policyFor, renewedDue } from "@/lib/policy";
import { addDays, calculateFine, calendarDaysBetween } from "@/lib/rules";
import type { AppNotification, Book, Copy, DepartmentCode, Fine, LibrarySettings, Loan, Material, Reservation, Review, User, WishlistEntry } from "@/types/library";
import type { VisitRow } from "@/server/db/repo";

const DAY = 86_400_000;
export const HISTORY_YEARS = 3;

export interface History {
  loans: Loan[];
  fines: Fine[];
  reservations: Reservation[];
  reviews: Review[];
  wishlist: WishlistEntry[];
  visits: VisitRow[];
  copies: Copy[];
  users: User[];
}

const COMMENTS: Record<number, string[]> = {
  5: ["Clear explanations and good worked examples. Helped before the exam.", "The exercises are the best part. Highly recommended.", "Everything the syllabus needs, nothing extra.", "Easy to follow even for a first read.", "Solved problems at the end of each chapter saved me a lot of time."],
  4: ["Good reference to keep next to the lecture notes.", "Dense in places but worth it.", "Recommended in class and I see why.", "Nice companion to the university notes."],
  3: ["A bit heavy for a first read; better once you know the basics.", "Older edition at the library, but the content mostly holds up.", "Okay, but I needed another book for a few topics."],
  2: ["Hard to follow without a teacher explaining it."],
};

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const at = (day: Date, hour: number, minute = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0);
const addDay = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

interface Holdings { byMaterial: Record<string, number>; books: Set<string> }
interface PendingFine { amount: number; createdMs: number; resolvedMs: number | null }

export function simulate(now: Date, rand: Rand, people: People, cat: Catalog, settings: LibrarySettings): History {
  const today = startOfDay(now);
  const start = addDay(today, -Math.round(365.25 * HISTORY_YEARS));
  const copiesByBook = new Map<string, Copy[]>();
  for (const c of cat.copies) copiesByBook.set(c.bookId, [...(copiesByBook.get(c.bookId) ?? []), c]);
  /** Copies on the shelf per title */
  const free = new Map<string, Copy[]>();
  for (const [id, list] of copiesByBook) free.set(id, list.filter((c) => c.status === "available"));
  const bookById = new Map(cat.books.map((b) => [b.id, b]));

  const loans: Loan[] = [];
  const fines: Fine[] = [];
  const reservations: Reservation[] = [];
  const visits: VisitRow[] = [];
  const queues = new Map<string, Reservation[]>();
  const holdings = new Map<string, Holdings>();
  const owed = new Map<string, PendingFine[]>();
  const visitedToday = new Set<string>();
  const events = new Map<number, (() => void)[]>();
  const personById = new Map<string, Person>();
  const staffIds = [people.staff[0].id, people.staff[1].id];
  let dayIdx = 0;
  let loanSeq = 0, fineSeq = 0, resSeq = 0, visitSeq = 0;
  const demoId = "u-s001";
  const demoFreeze = addDay(today, -20);

  const holdingsOf = (id: string) => {
    let h = holdings.get(id);
    if (!h) holdings.set(id, (h = { byMaterial: {}, books: new Set() }));
    return h;
  };
  const dayIndex = (d: Date) => Math.round((startOfDay(d).getTime() - start.getTime()) / DAY);
  const schedule = (d: Date, fn: () => void) => {
    const k = dayIndex(d);
    if (k >= dayIndex(today)) return false; // after the simulated range
    if (k <= dayIdx) { fn(); return true; } // same day: it happens later today
    const list = events.get(k) ?? [];
    list.push(fn);
    events.set(k, list);
    return true;
  };

  // Question papers by branch and semester
  const qpBy = new Map<string, Book>();
  for (const b of cat.books) {
    const m = /Question Papers: (\w+) Semester (\d)/.exec(b.title);
    if (b.material === "question_paper" && m) qpBy.set(`${m[1]}:${m[2]}`, b);
  }
  const bankBy = new Map<string, Book[]>();
  const refs = cat.books.filter((b) => b.material === "reference");
  for (const [k, list] of cat.bySemester) bankBy.set(k, list.filter((b) => b.material === "book_bank"));
  const textBy = new Map<string, Book[]>();
  for (const [k, list] of cat.bySemester) textBy.set(k, list.filter((b) => b.material === "text"));
  const refBy = new Map<string, Book[]>();
  for (const [k, list] of cat.bySemester) refBy.set(k, list.filter((b) => b.material === "reference"));

  const pickWeighted = (list: Book[]) => (list.length ? weightedPick(rand, list, list.map((b) => cat.weight.get(b.id) ?? 1)) : null);

  const ensureVisit = (p: Person | { user: User }, when: Date) => {
    const key = `${p.user.id}|${dayIndex(when)}`;
    if (visitedToday.has(key)) return;
    visitedToday.add(key);
    const enter = new Date(when.getTime() - between(rand, 2, 18) * 60_000);
    const stay = between(rand, 25, 200);
    const close = at(when, settings.closeHour, 0);
    const leave = new Date(Math.min(enter.getTime() + stay * 60_000, close.getTime()));
    if (enter.getTime() >= at(when, settings.openHour, 0).getTime()) visits.push({ id: `v${++visitSeq}`, userId: p.user.id, enteredAt: enter.toISOString(), leftAt: leave.toISOString() });
    else visits.push({ id: `v${++visitSeq}`, userId: p.user.id, enteredAt: at(when, settings.openHour, between(rand, 0, 10)).toISOString(), leftAt: leave.toISOString() });
  };

  const blocked = (u: User, atMs: number) => {
    const list = owed.get(u.id);
    if (!list) return false;
    let sum = 0;
    for (const f of list) if (f.createdMs <= atMs && (f.resolvedMs === null || f.resolvedMs > atMs)) sum += f.amount;
    return sum >= settings.fineBlockThreshold;
  };

  const releaseCopy = (book: Book, copy: Copy, when: Date) => {
    // Pass the copy straight to the next reader waiting for this title, if any
    const q = queues.get(book.id);
    while (q && q.length) {
      const r = q.shift()!;
      const reader = personById.get(r.userId);
      if (!reader || r.status !== "waiting") continue;
      if (reader.leaveAt && reader.leaveAt.getTime() < when.getTime() + 5 * DAY) {
        r.status = "cancelled"; r.resolvedAt = when.toISOString();
        continue;
      }
      const notifiedAt = when;
      const holdEnds = at(addDay(nextOpenDay(addDay(startOfDay(when), settings.holdWindowDays), settings), 0), settings.closeHour);
      r.status = "ready"; r.notifiedAt = notifiedAt.toISOString(); r.holdExpiresAt = holdEnds.toISOString();
      const collectDay = nextOpenDay(addDay(startOfDay(when), between(rand, 0, settings.holdWindowDays)), settings);
      const collected = chance(rand, 0.78) && collectDay.getTime() <= holdEnds.getTime();
      const finish = () => {
        const when2 = at(collectDay, pickHour(rand), between(rand, 0, 59));
        if (collected) {
          r.status = "fulfilled"; r.resolvedAt = when2.toISOString();
          ensureVisit(reader, when2);
          issue(reader, book, when2, copy);
        } else {
          r.status = "expired"; r.resolvedAt = holdEnds.toISOString();
          releaseCopy(book, copy, holdEnds);
        }
      };
      const when3 = collected ? collectDay : addDay(startOfDay(holdEnds), 1);
      if (!schedule(nextOpenDay(when3, settings), finish)) {
        // The decision lands after today: the copy stays held for this reader
        if (collected) r.resolvedAt = null;
        else if (holdEnds.getTime() <= now.getTime()) { r.status = "expired"; r.resolvedAt = holdEnds.toISOString(); free.get(book.id)!.push(copy); }
        else r.resolvedAt = null;
      }
      return;
    }
    free.get(book.id)!.push(copy);
  };

  /** Hand a copy to a reader: records the loan and plans when it comes back. */
  function issue(p: Person | { user: User; leaveAt: Date | null; lateProb: number }, book: Book, when: Date, copy: Copy, opt: { stayActive?: boolean; dueAt?: string; kept?: number } = {}): Loan {
    const rule = policyFor(settings, p.user, book.material);
    const D = rule.days;
    const dueAt = opt.dueAt ?? dueDate(when, D, settings);
    const loan: Loan = {
      id: `l${++loanSeq}`, bookId: book.id, userId: p.user.id, issuedAt: when.toISOString(), dueAt, returnedAt: null, copyId: copy.id,
      issuedById: chance(rand, 0.62) ? staffIds[0] : staffIds[1], renewalCount: 0, returnRequestedAt: null,
    };
    loans.push(loan);
    const h = holdingsOf(p.user.id);
    h.byMaterial[book.material] = (h.byMaterial[book.material] ?? 0) + 1;
    h.books.add(book.id);
    if (opt.stayActive) return loan;

    let kept: number;
    const isDemo = p.user.id === demoId;
    const late = !isDemo && chance(rand, p.lateProb * (book.material === "book_bank" ? 0.5 : D <= 1 ? 0.6 : 1));
    if (opt.kept !== undefined) kept = opt.kept;
    else if (D <= 1) kept = late ? 1 + Math.floor(-Math.log(1 - rand()) * 2) : 0;
    else if (book.material === "book_bank") kept = late ? D + 1 + Math.floor(-Math.log(1 - rand()) * 12) : Math.min(D, 100 + Math.floor(rand() * 85));
    else if (late) kept = D + 1 + Math.floor(-Math.log(1 - rand()) * 8) + (chance(rand, 0.05) ? between(rand, 30, 110) : 0);
    else kept = Math.max(1, D - Math.floor(-Math.log(1 - rand()) * 3.5));
    if (!isDemo && book.material === "text" && !late && chance(rand, 0.13)) {
      // renewed once and returned before the new due date
      loan.renewalCount = 1;
      loan.dueAt = renewedDue(dueAt, D, settings);
      kept = D + between(rand, 2, D);
    }
    if (isDemo) kept = Math.min(kept, 13);
    let back = nextOpenDay(addDay(startOfDay(when), kept), settings);
    if (p.leaveAt && back.getTime() > p.leaveAt.getTime() - DAY) back = nextOpenDay(addDay(startOfDay(p.leaveAt), -between(rand, 3, 9)), settings);
    if (back.getTime() < startOfDay(when).getTime()) back = startOfDay(when);
    const sameDay = back.getTime() === startOfDay(when).getTime();
    const hour = sameDay ? Math.min(16, when.getHours() + 1) : pickHour(rand);
    const returnedAt = at(back, hour, between(rand, 0, 59));
    if (returnedAt.getTime() <= when.getTime()) returnedAt.setTime(when.getTime() + 20 * 60_000);

    schedule(back, () => {
      loan.returnedAt = returnedAt.toISOString();
      const h2 = holdingsOf(p.user.id);
      h2.byMaterial[book.material]--;
      h2.books.delete(book.id);
      ensureVisit(p, returnedAt);
      const lateDays = calendarDaysBetween(loan.dueAt, returnedAt);
      if (lateDays > 0) {
        const amount = calculateFine(lateDays, settings.dailyLateFee);
        const ageDays = (today.getTime() - returnedAt.getTime()) / DAY;
        const roll = rand();
        const status: Fine["status"] = roll < (ageDays < 75 ? 0.3 : 0.025) ? "pending" : roll < (ageDays < 75 ? 0.35 : 0.075) ? "waived" : "paid";
        let resolvedAt: string | null = null;
        if (status !== "pending") {
          const rd = nextOpenDay(addDay(startOfDay(returnedAt), between(rand, 0, 6)), settings);
          resolvedAt = at(rd, pickHour(rand), between(rand, 0, 59)).toISOString();
          if (new Date(resolvedAt).getTime() > now.getTime()) resolvedAt = null;
        }
        const final: Fine["status"] = resolvedAt ? status : "pending";
        fines.push({
          id: `f${++fineSeq}`, userId: p.user.id, loanId: loan.id, bookId: book.id, amount: final === "waived" ? 0 : amount, originalAmount: amount, daysOverdue: lateDays,
          reason: `Returned ${lateDays} day${lateDays === 1 ? "" : "s"} late`, status: final, createdAt: returnedAt.toISOString(), resolvedAt,
        });
        const list = owed.get(p.user.id) ?? [];
        list.push({ amount, createdMs: returnedAt.getTime(), resolvedMs: final === "pending" ? null : resolvedAt ? new Date(resolvedAt).getTime() : null });
        owed.set(p.user.id, list);
      }
      releaseCopy(book, copy, returnedAt);
    });
    return loan;
  }

  const semAt = (p: Person, d: Date) => currentSemester(p.admissionYear, p.lateral, d) ?? 8;

  const choose = (p: Person, d: Date, sem: number): Book | null => {
    const dept = p.user.department as DepartmentCode;
    const year = Math.ceil(sem / 2);
    const m = d.getMonth() + 1;
    const exam = [4, 5, 11, 12].includes(m);
    const pickMaterial = weightedPick<Material | "general">(
      rand, ["text", "book_bank", "reference", "question_paper", "general"],
      [0.62, year >= 2 && p.user.id !== demoId ? 0.07 + 0.035 * (year - 2) : 0, 0.02, exam ? 0.17 : 0.03, 0.07],
    );
    if (pickMaterial === "general") return pickWeighted(cat.general);
    if (pickMaterial === "question_paper") return qpBy.get(`${dept}:${chance(rand, 0.7) ? sem : Math.max(1, sem - between(rand, 1, 2))}`) ?? null;
    if (pickMaterial === "reference") return pickWeighted(refBy.get(`${dept}:${sem}`) ?? []) ?? pickWeighted(refs);
    if (pickMaterial === "book_bank") {
      const pool = [...(bankBy.get(`${dept}:${sem}`) ?? []), ...(bankBy.get(`${dept}:${Math.max(1, sem - 1)}`) ?? [])];
      return pickWeighted(pool);
    }
    const s = chance(rand, 0.18) ? Math.max(1, sem - 1) : sem;
    return pickWeighted(textBy.get(`${dept}:${s}`) ?? []) ?? pickWeighted(cat.general);
  };

  const attemptBorrow = (p: Person, d: Date, when: Date, sem: number) => {
    const book = choose(p, d, sem);
    if (!book) return;
    const rule = policyFor(settings, p.user, book.material);
    const h = holdingsOf(p.user.id);
    if (rule.max <= 0 || (h.byMaterial[book.material] ?? 0) >= rule.max || h.books.has(book.id)) return;
    if (blocked(p.user, when.getTime())) return;
    const stack = free.get(book.id);
    if (!stack || stack.length === 0) {
      // Out of stock: some readers join the waiting list or add the title to their wishlist
      if (book.material === "text" || book.material === "book_bank") {
        if (chance(rand, 0.5) && p.user.id !== demoId) {
          const q = queues.get(book.id) ?? [];
          if (q.some((r) => r.userId === p.user.id)) return;
          const r: Reservation = { id: `r${++resSeq}`, bookId: book.id, userId: p.user.id, createdAt: when.toISOString(), status: "waiting", notifiedAt: null, holdExpiresAt: null, resolvedAt: null };
          reservations.push(r);
          q.push(r);
          queues.set(book.id, q);
          // Gives up waiting after a couple of weeks
          schedule(nextOpenDay(addDay(startOfDay(when), between(rand, 7, 28)), settings), () => {
            if (r.status === "waiting") {
              r.status = "cancelled"; r.resolvedAt = at(addDay(startOfDay(when), 14), 12).toISOString();
              const qq = queues.get(book.id);
              if (qq) queues.set(book.id, qq.filter((x) => x !== r));
            }
          });
        }
      }
      return;
    }
    ensureVisit(p, when);
    issue(p, book, when, stack.pop()!);
  };

  /* ---- the day-by-day loop ---- */
  const everyone: Person[] = [
    ...people.students,
    ...people.faculty.map<Person>((u) => ({ user: u, dob: new Date(1980, 0, 1), admissionYear: 2010, lateral: false, kind: "current", propensity: 0.5 + rand() * 0.6, lateProb: 0.06, joinAt: new Date(u.joinedAt), leaveAt: null })),
  ];
  for (const p of everyone) personById.set(p.user.id, p);
  const BASE = 0.052;
  const VISIT = 0.135;
  const totalDays = dayIndex(today);

  for (let k = 0; k < totalDays; k++) {
    dayIdx = k;
    const d = addDay(start, k);
    if (!isOpenDay(d, settings)) continue;
    visitedToday.clear();
    const todays = events.get(k);
    if (todays) {
      events.delete(k);
      for (const fn of todays) fn();
    }
    const w = dayWeight(d);
    const dMs = d.getTime();
    for (const p of everyone) {
      if (p.joinAt.getTime() > dMs + DAY || (p.leaveAt && p.leaveAt.getTime() <= dMs)) continue;
      const isFaculty = p.user.tier === "Faculty";
      const sem = isFaculty ? between(rand, 1, 8) : semAt(p, d);
      const yearFactor = isFaculty ? 0.5 : sem <= 2 ? 0.75 : sem >= 7 ? 1.1 : 1;
      // Last weeks before leaving, students stop borrowing
      if (p.leaveAt && p.leaveAt.getTime() - dMs < 12 * DAY) continue;
      if (p.user.id === demoId && d.getTime() > demoFreeze.getTime()) continue;
      const rate = BASE * p.propensity * w * yearFactor;
      const n = poisson(rand, rate);
      for (let i = 0; i < n; i++) attemptBorrow(p, d, at(d, pickHour(rand), between(rand, 0, 59)), sem);
      // Reading room: visits without borrowing
      if (chance(rand, Math.min(0.55, VISIT * Math.pow(p.propensity, 0.55) * w * (isFaculty ? 0.25 : 1)))) ensureVisit(p, at(d, pickHour(rand), between(rand, 0, 59)));
    }
  }

  /* ---- the demo student's own story ---- */
  const demo = personById.get(demoId)!;
  const demoSem = semAt(demo, today);
  const dept = demo.user.department as DepartmentCode;
  const take = (book: Book | null | undefined) => {
    if (!book) return null;
    const c = free.get(book.id)?.pop();
    return c ? { book, c } : null;
  };
  const demoLoan = (book: Book | null | undefined, ago: number, opt: Parameters<typeof issue>[4] = {}) => {
    const t = take(book);
    if (!t) return;
    issue(demo, t.book, at(addDay(today, -ago), 11, between(rand, 0, 50)), t.c, { stayActive: true, ...opt });
  };
  const sample = (pool: Book[]) => pool.filter((b) => (free.get(b.id)?.length ?? 0) > 1);
  const current = sample(textBy.get(`${dept}:${demoSem}`) ?? []);
  const lastSem = sample(textBy.get(`${dept}:${Math.max(1, demoSem - 1)}`) ?? []);
  demoLoan(current[0], 9, { dueAt: at(addDay(today, 1), settings.closeHour).toISOString() });
  demoLoan(sample(bankBy.get(`${dept}:${demoSem}`) ?? [])[0] ?? sample(bankBy.get(`${dept}:${demoSem - 1}`) ?? [])[0], 45);
  const lateBook = take(lastSem[0]);
  if (lateBook) {
    const issuedAt = at(addDay(today, -31), 11, 20);
    const l = issue(demo, lateBook.book, issuedAt, lateBook.c, { stayActive: true });
    l.returnedAt = at(addDay(today, -12), 12, 5).toISOString();
    holdingsOf(demoId).byMaterial.text--;
    holdingsOf(demoId).books.delete(lateBook.book.id);
    const lateDays = calendarDaysBetween(l.dueAt, l.returnedAt);
    fines.push({ id: `f${++fineSeq}`, userId: demoId, loanId: l.id, bookId: l.bookId, amount: calculateFine(lateDays, settings.dailyLateFee), originalAmount: calculateFine(lateDays, settings.dailyLateFee), daysOverdue: lateDays, reason: `Returned ${lateDays} days late`, status: "pending", createdAt: l.returnedAt, resolvedAt: null });
    free.get(lateBook.book.id)!.push(lateBook.c);
  }
  // A held copy waiting for the demo student, and a waiting list on a title that has run out
  const heldBook = cat.general.find((b) => b.id === "b4" && (free.get(b.id)?.length ?? 0) > 0) ?? cat.general.find((b) => (free.get(b.id)?.length ?? 0) > 0);
  if (heldBook) {
    reservations.push({ id: `r${++resSeq}`, bookId: heldBook.id, userId: demoId, createdAt: at(addDay(today, -8), 12).toISOString(), status: "ready", notifiedAt: at(addDay(today, -1), 11).toISOString(), holdExpiresAt: at(addDay(today, settings.holdWindowDays - 1), settings.closeHour).toISOString(), resolvedAt: null });
  }
  const dry = (textBy.get(`${dept}:${demoSem}`) ?? []).concat(textBy.get(`${dept}:${demoSem - 1}`) ?? []).find((b) => (free.get(b.id)?.length ?? 0) === 0 && (copiesByBook.get(b.id)?.length ?? 0) > 0 && !holdingsOf(demoId).books.has(b.id));
  if (dry) reservations.push({ id: `r${++resSeq}`, bookId: dry.id, userId: demoId, createdAt: at(addDay(today, -2), 15).toISOString(), status: "waiting", notifiedAt: null, holdExpiresAt: null, resolvedAt: null });

  // Anything still waiting should be recent (older waiting lists were cancelled by the loop already)
  for (const r of reservations) {
    if (r.status === "waiting" && r.userId !== demoId && now.getTime() - new Date(r.createdAt).getTime() > 30 * DAY) { r.status = "cancelled"; r.resolvedAt = addDays(r.createdAt, 21); }
  }

  /* ---- copies on loan right now ---- */
  const copyById = new Map(cat.copies.map((c) => [c.id, c]));
  for (const l of loans) if (!l.returnedAt && l.copyId) copyById.get(l.copyId)!.status = "on_loan";

  /* ---- members with unpaid fines over the limit are blocked ---- */
  const users = [...people.staff, ...people.faculty, ...people.students.map((s) => s.user)].map((u) => ({ ...u, annualReadingGoal: u.id === demoId ? 30 : u.annualReadingGoal }));
  const byId = new Map(users.map((u) => [u.id, u]));
  const pendingBy = new Map<string, number>();
  for (const f of fines) if (f.status === "pending") pendingBy.set(f.userId, (pendingBy.get(f.userId) ?? 0) + f.amount);
  for (const [id, sum] of pendingBy) {
    const u = byId.get(id)!;
    if (sum >= settings.fineBlockThreshold && u.status === "active") u.status = "suspended";
  }

  /* ---- reviews ---- */
  const reviews: Review[] = [];
  const seenReview = new Set<string>();
  for (const l of loans) {
    if (!l.returnedAt || !chance(rand, 0.02)) continue;
    const b = bookById.get(l.bookId)!;
    if (b.material === "question_paper" || b.material === "reference") continue;
    const key = `${l.userId}|${l.bookId}`;
    if (seenReview.has(key)) continue;
    seenReview.add(key);
    const rating = weightedPick(rand, [5, 4, 3, 2], [0.38, 0.4, 0.17, 0.05]);
    const when = new Date(Math.min(now.getTime() - DAY, new Date(l.returnedAt).getTime() + between(rand, 0, 5) * DAY));
    reviews.push({ id: `rv${reviews.length + 1}`, bookId: l.bookId, userId: l.userId, rating, comment: chance(rand, 0.7) ? pick(rand, COMMENTS[rating]) : "", createdAt: when.toISOString() });
  }

  /* ---- wishlists: students want what is hard to get ---- */
  const wishlist: WishlistEntry[] = [];
  const wished = new Set<string>();
  const stockedOut = cat.books.filter((b) => (b.material === "text" || b.material === "book_bank") && (free.get(b.id)?.length ?? 0) === 0 && (copiesByBook.get(b.id)?.length ?? 0) > 0);
  for (const p of people.students) {
    if (p.kind !== "current") continue;
    const n = poisson(rand, 1.15);
    for (let i = 0; i < n; i++) {
      const sem = semAt(p, today);
      const d = p.user.department as DepartmentCode;
      const pool = chance(rand, 0.4) ? cat.general : chance(rand, 0.55) ? stockedOut.filter((b) => b.courseCodes.length && (cat.bySemester.get(`${d}:${sem}`) ?? []).includes(b)) : (cat.bySemester.get(`${d}:${sem}`) ?? []);
      const b = pickWeighted(pool.length ? pool : cat.general);
      if (!b || b.material === "question_paper") continue;
      const key = `${p.user.id}|${b.id}`;
      if (wished.has(key)) continue;
      wished.add(key);
      wishlist.push({ userId: p.user.id, bookId: b.id, addedAt: addDays(now, -between(rand, 1, 160)) });
    }
  }
  for (const b of cat.general.slice(0, 3)) {
    const key = `${demoId}|${b.id}`;
    if (!wished.has(key) && b.id !== "b6") { wished.add(key); wishlist.push({ userId: demoId, bookId: b.id, addedAt: addDays(now, -between(rand, 3, 40)) }); }
  }
  void normal;
  return { loans, fines, reservations, reviews, wishlist, visits, copies: cat.copies, users };
}
