/**
 * server/analytics.ts
 * Reads the full history from the database (not the windowed client snapshot) and builds the analytics report.
 */
import { getDb } from "@/server/db/client";
import { buildReport, dayStart, ymd, DAY } from "@/lib/analytics/compute";
import { parseReg, parseRoll } from "@/lib/makaut";
import type { ABook, AFine, ALoan, AnalyticsFilters, AnalyticsInput, ARes, AUser, AVisit, AWish, Report } from "@/lib/analytics/types";

export const READING_ROOM_SEATS = 150;
type R = Record<string, unknown>;
const ms = (c: string) => `(EXTRACT(EPOCH FROM ${c}) * 1000)::float8`;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function loadAnalyticsInput(now = Date.now()): Promise<AnalyticsInput> {
  const db = await getDb();
  const q = async (sql: string) => (await db.query<R>(sql)).rows;
  const [users, books, loans, fines, reservations, wishlist, visits] = await Promise.all([
    q(`SELECT id, name, tier, department, semester, status, gender, roll_no, reg_no, ${ms("joined_at")} AS joined, ${ms("left_at")} AS left_at FROM users WHERE role = 'member'`),
    q(`SELECT b.id, b.title, b.material, b.subject, b.total_copies, b.available_copies, ${ms("b.created_at")} AS created,
         (SELECT count(*) FROM copies c WHERE c.book_id = b.id AND c.status = 'lost')::int AS lost,
         (SELECT count(*) FROM copies c WHERE c.book_id = b.id AND c.status = 'damaged')::int AS damaged FROM books b`),
    q(`SELECT id, book_id, user_id, ${ms("issued_at")} AS issued, ${ms("due_at")} AS due, ${ms("returned_at")} AS returned, renewal_count FROM loans`),
    q(`SELECT id, user_id, amount::float8 AS amount, original_amount::float8 AS original, days_overdue, status, ${ms("created_at")} AS created, ${ms("resolved_at")} AS resolved FROM fines`),
    q(`SELECT id, book_id, user_id, status, ${ms("created_at")} AS created, ${ms("notified_at")} AS notified, ${ms("resolved_at")} AS resolved FROM reservations`),
    q(`SELECT user_id, book_id, ${ms("added_at")} AS added FROM wishlist`),
    q(`SELECT user_id, ${ms("entered_at")} AS entered, ${ms("left_at")} AS left_at FROM visits`),
  ]);

  const aUsers: AUser[] = users.map((u) => {
    const roll = u.roll_no ? parseRoll(String(u.roll_no)) : null;
    const reg = u.reg_no ? parseReg(String(u.reg_no)) : null;
    const student = u.tier === "Student";
    return {
      id: String(u.id), name: String(u.name), tier: u.tier as AUser["tier"], dept: u.department ? String(u.department) : null, semester: num(u.semester),
      status: u.status as AUser["status"], gender: u.gender === "female" ? "female" : "male", roll: String(u.roll_no ?? ""), joinedAt: Number(u.joined), leftAt: num(u.left_at),
      lateral: !!reg && typeof reg !== "string" && reg.lateral, adm: student && roll && typeof roll !== "string" ? roll.admissionYear : null,
    };
  });
  const aBooks: ABook[] = books.map((b) => ({
    id: String(b.id), title: String(b.title), material: b.material as ABook["material"], subject: String(b.subject), total: Number(b.total_copies), available: Number(b.available_copies),
    createdAt: Number(b.created), lost: Number(b.lost), damaged: Number(b.damaged),
  }));
  const aLoans: ALoan[] = loans.map((l) => ({ id: String(l.id), bookId: String(l.book_id), userId: String(l.user_id), issued: Number(l.issued), due: Number(l.due), returned: num(l.returned), renewals: Number(l.renewal_count) }));
  const aFines: AFine[] = fines.map((f) => ({ id: String(f.id), userId: String(f.user_id), amount: Number(f.amount), original: Number(f.original), days: Number(f.days_overdue), status: f.status as AFine["status"], created: Number(f.created), resolved: num(f.resolved) }));
  const aRes: ARes[] = reservations.map((r) => ({ id: String(r.id), bookId: String(r.book_id), userId: String(r.user_id), created: Number(r.created), status: r.status as ARes["status"], notified: num(r.notified), resolved: num(r.resolved) }));
  const aWish: AWish[] = wishlist.map((w) => ({ userId: String(w.user_id), bookId: String(w.book_id), added: Number(w.added) }));
  const aVisits: AVisit[] = visits.map((v) => ({ userId: String(v.user_id), entered: Number(v.entered), left: num(v.left_at) }));
  return { now, users: aUsers, books: aBooks, loans: aLoans, fines: aFines, reservations: aRes, wishlist: aWish, visits: aVisits, seats: READING_ROOM_SEATS };
}

export function defaultFilters(now = Date.now()): AnalyticsFilters {
  const today = dayStart(now);
  return { from: ymd(today - 29 * DAY), to: ymd(today), dept: "all", year: "all", who: "all" };
}

let cache: { at: number; input: Promise<AnalyticsInput> } | null = null;
/** The raw rows are reused for 30 seconds so flicking through filters does not reread the whole database each time. */
export async function runAnalytics(filters: AnalyticsFilters): Promise<Report> {
  if (!cache || Date.now() - cache.at > 30_000) {
    const input = loadAnalyticsInput();
    cache = { at: Date.now(), input };
    input.catch(() => { cache = null; });
  }
  return buildReport(await cache.input, filters);
}
