/**
 * server/topup.ts
 * Brings the demo library up to today. The days since the last recorded activity are replayed one open day at a
 * time through the library's own issue / return / fine rules, with the clock set to each simulated moment, so the
 * new records are exactly what the real desk would have produced. Existing and hand-entered data is never touched,
 * and nothing is created for the future.
 */
import { dayWeight, pickHour } from "@/data/demo/calendar";
import { between, chance, mulberry32, poisson, weightedPick } from "@/data/demo/rng";
import { getCourse } from "@/lib/academics";
import { fail, ok } from "@/lib/engine/actions";
import { currentSemester, parseReg, parseRoll } from "@/lib/makaut";
import { isOpenDay, policyFor } from "@/lib/policy";
import { insertVisits, type VisitRow } from "@/server/db/repo";
import type { Queryable } from "@/server/db/client";
import type { Engine } from "@/server/service";
import type { ActionResult, Book, Material, User } from "@/types/library";

const DAY = 86_400_000;
export const MAX_TOPUP_DAYS = 125;

export interface TopUpSummary { from: string; to: string; openDays: number; issued: number; returned: number; finesPaid: number; visits: number }

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const at = (d: Date, h: number, m = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m, 0);
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const label = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Runs fn with `new Date()` and `Date.now()` returning a time the function controls. Everything inside must be synchronous. */
function withClock<T>(fn: (setNow: (d: Date) => void) => T): T {
  const Real = Date;
  let t = Real.now();
  class Fake extends Real {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(t);
      else super(...(args as [number]));
    }
    static now() { return t; }
  }
  (globalThis as { Date: DateConstructor }).Date = Fake as unknown as DateConstructor;
  try {
    return fn((d) => { t = d.getTime(); });
  } finally {
    (globalThis as { Date: DateConstructor }).Date = Real;
  }
}

export async function lastActivityAt(q: Queryable): Promise<number> {
  const { rows } = await q.query<{ t: string | number | null }>(
    `SELECT GREATEST(
       (SELECT max(EXTRACT(EPOCH FROM issued_at)) FROM loans),
       (SELECT max(EXTRACT(EPOCH FROM returned_at)) FROM loans),
       (SELECT max(EXTRACT(EPOCH FROM entered_at)) FROM visits)) * 1000 AS t`
  );
  return Number(rows[0]?.t ?? 0);
}

export async function topUp(engine: Engine, q: Queryable): Promise<ActionResult<TopUpSummary>> {
  const realNow = new Date();
  const today = startOfDay(realNow);
  const last = await lastActivityAt(q);
  if (!last) return fail("There is no history to continue from. Run npm run db:reset.");
  const gapStart = addDays(startOfDay(new Date(last)), 1);
  const allDays: Date[] = [];
  for (let d = gapStart; d.getTime() <= today.getTime(); d = addDays(d, 1)) allDays.push(d);
  if (allDays.length === 0) return ok({ from: label(today), to: label(today), openDays: 0, issued: 0, returned: 0, finesPaid: 0, visits: 0 }, "The demo is already up to date.");
  if (allDays.length > MAX_TOPUP_DAYS) return fail(`The demo data stops ${allDays.length} days ago, which is too long to fill in. Run npm run db:reset for a fresh set.`);

  const rand = mulberry32(Math.floor(realNow.getTime() / 1000));
  const s0 = engine.get();
  const settings = s0.settings;
  const bookById = new Map(s0.books.map((b) => [b.id, b]));
  const people = s0.users.filter((u) => u.role === "member" && u.status === "active");

  // Habits learned from the 60 days before the gap
  const windowStart = last - 60 * DAY;
  const since = new Date(windowStart).toISOString();
  const loanCount = new Map<string, number>();
  const bookPop = new Map<string, number>();
  let recentTotal = 0;
  for (const r of (await q.query<{ k: string; n: number }>("SELECT user_id AS k, count(*)::int AS n FROM loans WHERE issued_at >= $1 GROUP BY 1", [since])).rows) { loanCount.set(r.k, r.n); recentTotal += r.n; }
  for (const r of (await q.query<{ k: string; n: number }>("SELECT book_id AS k, count(*)::int AS n FROM loans WHERE issued_at >= $1 GROUP BY 1", [since])).rows) bookPop.set(r.k, r.n);
  let weightSum = 0;
  for (let i = 0; i < 60; i++) {
    const d = startOfDay(new Date(last - i * DAY));
    if (isOpenDay(d, settings)) weightSum += dayWeight(d);
  }
  const unitIssues = recentTotal / Math.max(1, weightSum);
  const vr = await q.query<{ n: string }>("SELECT count(*)::int AS n FROM visits WHERE entered_at >= $1", [new Date(windowStart).toISOString()]);
  const unitVisits = Number(vr.rows[0]?.n ?? 0) / Math.max(1, weightSum);

  // Which books suit which student (their branch and semester), by kind
  const pools = new Map<string, Book[]>();
  const all = new Map<Material, Book[]>();
  const push = (m: Map<string, Book[]> | Map<Material, Book[]>, k: string, b: Book) => { const mm = m as Map<string, Book[]>; (mm.get(k) ?? mm.set(k, []).get(k)!).push(b); };
  for (const b of s0.books) {
    if (b.material === "departmental") continue;
    push(all, b.material, b);
    for (const code of b.courseCodes) {
      const c = getCourse(code);
      if (!c) continue;
      for (const dep of c.departments) push(pools, `${dep}:${c.semester}:${b.material}`, b);
    }
  }
  const semesterOf = (u: User, d: Date): number => {
    const roll = u.rollNo ? parseRoll(u.rollNo) : null;
    const reg = u.regNo ? parseReg(u.regNo) : null;
    if (roll && typeof roll !== "string") {
      const s = currentSemester(roll.admissionYear, !!reg && typeof reg !== "string" && reg.lateral, d);
      if (s) return s;
    }
    return u.semester ?? 1;
  };
  const pickBook = (u: User, d: Date): Book | null => {
    const faculty = u.tier !== "Student";
    const mat: Material = weightedPick(rand, ["text", "question_paper", "book_bank", "reference"] as Material[], faculty ? [80, 8, 0, 12] : [70, 22, 5, 3]);
    const own = !faculty && u.department ? pools.get(`${u.department}:${semesterOf(u, d)}:${mat}`) : undefined;
    const list = own && own.length && chance(rand, 0.85) ? own : all.get(mat) ?? [];
    if (!list.length) return null;
    return weightedPick(rand, list, list.map((b) => 1 + (bookPop.get(b.id) ?? 0) * 3 + (b.availableCopies > 0 ? 1 : 0)));
  };

  // A title returned during this run is not lent to the same member again in it (the database allows one open copy per member and title)
  const returnedKeys = new Set<string>();
  const visitRows: VisitRow[] = [];
  const summary: TopUpSummary = { from: label(allDays[0]), to: label(today), openDays: 0, issued: 0, returned: 0, finesPaid: 0, visits: 0 };
  const ts = realNow.getTime();
  let vSeq = 0;

  withClock((setNow) => {
    for (const day of allDays) {
      if (!isOpenDay(day, settings)) continue;
      summary.openDays++;
      const isToday = day.getTime() === today.getTime();
      const canDo = (when: Date) => when.getTime() <= realNow.getTime() - 60_000;
      setNow(at(day, 10, 0));
      engine.actions.syncSystemState();

      // 1. Returns
      const open = engine.get().loans.filter((l) => !l.returnedAt && new Date(l.issuedAt).getTime() < day.getTime());
      for (const l of open) {
        const book = bookById.get(l.bookId);
        const user = engine.get().users.find((u) => u.id === l.userId);
        if (!book || !user) continue;
        const D = policyFor(settings, user, book.material).days;
        const due = new Date(l.dueAt);
        const late = startOfDay(due).getTime() < day.getTime();
        const p = late ? (D >= 100 ? 0.06 : 0.28) : D >= 100 ? 1 / (D * 1.15) : 1 / (D * 0.9);
        if (!chance(rand, p)) continue;
        const when = at(day, pickHour(rand), between(rand, 0, 59));
        if (isToday && !canDo(when)) continue;
        setNow(when);
        if (engine.actions.processReturn(l.id).ok) { summary.returned++; returnedKeys.add(`${l.userId}|${l.bookId}`); }
      }

      // 2. Fines get paid some days after they are charged
      for (const f of engine.get().fines.filter((x) => x.status === "pending")) {
        if (new Date(f.createdAt).getTime() >= day.getTime() || !chance(rand, 0.22)) continue;
        const when = at(day, pickHour(rand), between(rand, 0, 59));
        if (isToday && !canDo(when)) continue;
        setNow(when);
        if (engine.actions.collectFine(f.id).ok) summary.finesPaid++;
      }

      // 3. New loans, with the matching reading-room visit
      const visitedToday = new Set<string>();
      const enter = (u: User, when: Date) => {
        if (visitedToday.has(u.id)) return;
        visitedToday.add(u.id);
        const entered = new Date(when.getTime() - between(rand, 2, 18) * 60_000);
        const close = at(day, settings.closeHour, 0);
        const left = new Date(Math.min(entered.getTime() + between(rand, 25, 200) * 60_000, close.getTime()));
        if (entered.getTime() <= realNow.getTime()) visitRows.push({ id: `vt${ts}-${++vSeq}`, userId: u.id, enteredAt: entered.toISOString(), leftAt: isToday && left.getTime() > realNow.getTime() ? null : left.toISOString() });
      };
      const n = poisson(rand, unitIssues * dayWeight(day));
      for (let i = 0; i < n; i++) {
        const user = weightedPick(rand, people, people.map((u) => (loanCount.get(u.id) ?? 0) + 0.5));
        const when = at(day, pickHour(rand), between(rand, 0, 59));
        if (isToday && !canDo(when)) continue;
        for (let tries = 0; tries < 3; tries++) {
          const book = pickBook(user, day);
          if (!book) break;
          if (returnedKeys.has(`${user.id}|${book.id}`)) continue;
          setNow(when);
          const r = engine.actions.issueLoan(user.id, book.id, "card_scan");
          if (!r.ok) continue;
          summary.issued++;
          loanCount.set(user.id, (loanCount.get(user.id) ?? 0) + 1);
          bookPop.set(book.id, (bookPop.get(book.id) ?? 0) + 1);
          enter(user, when);
          // Reading-room kinds come back the same day
          if (policyFor(settings, user, book.material).days <= 1 && chance(rand, 0.96)) {
            const back = new Date(Math.min(when.getTime() + between(rand, 30, 150) * 60_000, at(day, settings.closeHour, -10).getTime()));
            if (!isToday || canDo(back)) { setNow(back); if (engine.actions.processReturn(r.data.id).ok) summary.returned++; }
          }
          break;
        }
      }

      // 4. Visitors who only came to read
      const extra = poisson(rand, unitVisits * dayWeight(day)) - visitedToday.size;
      for (let i = 0; i < extra; i++) {
        const user = weightedPick(rand, people, people.map((u) => (loanCount.get(u.id) ?? 0) + 1));
        const when = at(day, pickHour(rand), between(rand, 0, 59));
        if (isToday && !canDo(when)) continue;
        enter(user, when);
      }
    }
  });

  summary.visits = visitRows.length;
  await insertVisits(q, visitRows);
  return ok(summary, summary.issued + summary.returned === 0 ? "Nothing to add yet." : `Added ${summary.openDays} open days: ${summary.issued} books issued, ${summary.returned} returned.`);
}
