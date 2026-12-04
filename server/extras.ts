/**
 * server/extras.ts
 * Everything that sits beside the circulation engine and is read or written straight from the database:
 * e-mail preferences and the outbox, book requests, notices, the reading-room desk, and the semester rollover.
 */
import { randomBytes } from "node:crypto";
import { currentSemester, parseReg, parseRoll } from "@/lib/makaut";
import type { Queryable } from "@/server/db/client";
import type { Loaded } from "@/server/db/repo";
import type { AppNotification } from "@/types/library";

export const READING_ROOM_SEATS = 150;
const newId = (p: string) => `${p}_${randomBytes(6).toString("hex")}`;
const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/* ------------------------------ e-mail ------------------------------ */

export interface EmailPref { optIn: boolean | null }

export async function getEmailPref(q: Queryable, userId: string): Promise<EmailPref> {
  const { rows } = await q.query<{ opt_in: boolean }>("SELECT opt_in FROM email_prefs WHERE user_id = $1", [userId]);
  return { optIn: rows[0] ? rows[0].opt_in : null };
}

export async function setEmailPref(q: Queryable, userId: string, optIn: boolean): Promise<void> {
  await q.query(
    `INSERT INTO email_prefs (user_id, opt_in, token, decided_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (user_id) DO UPDATE SET opt_in = EXCLUDED.opt_in, decided_at = now()`,
    [userId, optIn, randomBytes(18).toString("base64url")]
  );
}

/** Used by the link at the bottom of every e-mail. Returns the person's name, or null for an unknown link. */
export async function unsubscribeByToken(q: Queryable, token: string): Promise<string | null> {
  const { rows } = await q.query<{ name: string }>(
    "UPDATE email_prefs SET opt_in = false, decided_at = now() WHERE token = $1 RETURNING (SELECT name FROM users WHERE id = user_id) AS name",
    [token]
  );
  return rows[0]?.name ?? null;
}

export const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/**
 * Turns notifications created by this change into e-mails for the members who opted in. Demo mode keeps the
 * message in the outbox instead of sending it; a real mail sender would be called from here.
 */
export async function queueEmails(q: Queryable, before: Loaded, after: { notifications: AppNotification[] }): Promise<void> {
  const known = before.snapshot.get("notifications");
  const fresh = after.notifications.filter((n) => !known?.has(n.id) && !n.read && Date.now() - new Date(n.createdAt).getTime() < 10 * 60_000);
  if (!fresh.length) return;
  const ids = [...new Set(fresh.map((n) => n.userId))];
  const { rows } = await q.query<{ user_id: string; token: string; email: string; name: string }>(
    "SELECT p.user_id, p.token, u.email, u.name FROM email_prefs p JOIN users u ON u.id = p.user_id WHERE p.opt_in AND u.email <> '' AND p.user_id = ANY($1::text[])",
    [ids]
  );
  if (!rows.length) return;
  const who = new Map(rows.map((r) => [r.user_id, r]));
  for (const n of fresh) {
    const r = who.get(n.userId);
    if (!r) continue;
    const body = `Hello ${r.name.split(" ")[0]},\n\n${n.message}\n\nMIT Central Library\nMallabhum Institute of Technology, Bishnupur\n\n--\nYou get these e-mails because you chose to. Stop them any time: ${appUrl()}/unsubscribe/${r.token}`;
    await q.query("INSERT INTO outbox (id, user_id, to_email, subject, body, kind, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)", [newId("m"), n.userId, r.email, n.title, body, n.type, n.createdAt]);
  }
}

export interface OutboxRow { id: string; userId: string; to: string; subject: string; body: string; kind: string; createdAt: string; name?: string }
export async function listOutbox(q: Queryable, scope: { userId?: string }): Promise<OutboxRow[]> {
  const { rows } = await q.query<Record<string, unknown>>(
    `SELECT o.id, o.user_id, o.to_email, o.subject, o.body, o.kind, o.created_at, u.name FROM outbox o JOIN users u ON u.id = o.user_id
     ${scope.userId ? "WHERE o.user_id = $1" : ""} ORDER BY o.created_at DESC LIMIT 200`,
    scope.userId ? [scope.userId] : []
  );
  return rows.map((r) => ({ id: str(r.id), userId: str(r.user_id), to: str(r.to_email), subject: str(r.subject), body: str(r.body), kind: str(r.kind), createdAt: iso(r.created_at)!, name: str(r.name) }));
}

/* ------------------------- book requests -------------------------- */

export interface BookRequestRow { id: string; userId: string; name: string; roll: string; title: string; author: string; note: string; status: "open" | "ordered" | "added" | "declined"; response: string; createdAt: string; resolvedAt: string | null }
export async function listRequests(q: Queryable, scope: { userId?: string }): Promise<BookRequestRow[]> {
  const { rows } = await q.query<Record<string, unknown>>(
    `SELECT r.*, u.name, u.roll_no FROM book_requests r JOIN users u ON u.id = r.user_id ${scope.userId ? "WHERE r.user_id = $1" : ""} ORDER BY (r.status = 'open') DESC, r.created_at DESC LIMIT 300`,
    scope.userId ? [scope.userId] : []
  );
  return rows.map((r) => ({ id: str(r.id), userId: str(r.user_id), name: str(r.name), roll: str(r.roll_no), title: str(r.title), author: str(r.author), note: str(r.note), status: r.status as BookRequestRow["status"], response: str(r.response), createdAt: iso(r.created_at)!, resolvedAt: iso(r.resolved_at) }));
}

/* ----------------------------- notices ---------------------------- */

export interface NoticeRow { id: string; title: string; body: string; createdAt: string; expiresAt: string | null }
export async function listNotices(q: Queryable, includeExpired = false): Promise<NoticeRow[]> {
  const { rows } = await q.query<Record<string, unknown>>(`SELECT * FROM notices ${includeExpired ? "" : "WHERE expires_at IS NULL OR expires_at > now()"} ORDER BY created_at DESC LIMIT 50`);
  return rows.map((r) => ({ id: str(r.id), title: str(r.title), body: str(r.body), createdAt: iso(r.created_at)!, expiresAt: iso(r.expires_at) }));
}

/* ---------------------------- reading room ---------------------------- */

export interface InsideRow { visitId: string; userId: string; name: string; roll: string; department: string; enteredAt: string }
export interface RoomState { inside: InsideRow[]; today: number; seats: number }

/** Anyone still marked inside from an earlier day is closed at 17:00 that day (they forgot to scan out). */
export async function roomState(q: Queryable): Promise<RoomState> {
  await q.query(
    `UPDATE visits SET left_at = date_trunc('day', entered_at AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' + interval '17 hours'
     WHERE left_at IS NULL AND entered_at < date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`
  );
  const { rows } = await q.query<Record<string, unknown>>(
    `SELECT v.id, v.user_id, v.entered_at, u.name, u.roll_no, u.department FROM visits v JOIN users u ON u.id = v.user_id WHERE v.left_at IS NULL ORDER BY v.entered_at DESC`
  );
  const t = await q.query<{ n: number }>("SELECT count(*)::int AS n FROM visits WHERE entered_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'");
  return {
    inside: rows.map((r) => ({ visitId: str(r.id), userId: str(r.user_id), name: str(r.name), roll: str(r.roll_no), department: str(r.department), enteredAt: iso(r.entered_at)! })),
    today: t.rows[0]?.n ?? 0,
    seats: READING_ROOM_SEATS,
  };
}

/* ------------------------- semester rollover ------------------------- */

export interface RolloverPlan { advance: number; graduate: number; unchanged: number; changes: { id: string; semester: number | null; graduate: boolean }[] }

/** Works out each current student's semester from their roll and registration numbers and today's date. */
export async function planRollover(q: Queryable, at = new Date()): Promise<RolloverPlan> {
  const { rows } = await q.query<{ id: string; roll_no: string; reg_no: string; semester: number | null }>(
    "SELECT id, roll_no, reg_no, semester FROM users WHERE role = 'member' AND tier = 'Student' AND status IN ('active','suspended')"
  );
  const plan: RolloverPlan = { advance: 0, graduate: 0, unchanged: 0, changes: [] };
  for (const r of rows) {
    const roll = r.roll_no ? parseRoll(r.roll_no) : null;
    if (!roll || typeof roll === "string") { plan.unchanged++; continue; }
    const reg = r.reg_no ? parseReg(r.reg_no) : null;
    const lateral = !!reg && typeof reg !== "string" && reg.lateral;
    const sem = currentSemester(roll.admissionYear, lateral, at);
    if (sem === null) { plan.graduate++; plan.changes.push({ id: r.id, semester: null, graduate: true }); continue; }
    if (sem !== r.semester) { plan.advance++; plan.changes.push({ id: r.id, semester: sem, graduate: false }); } else plan.unchanged++;
  }
  return plan;
}

export async function applyRollover(q: Queryable, plan: RolloverPlan): Promise<void> {
  for (const c of plan.changes) {
    if (c.graduate) await q.query("UPDATE users SET status = 'alumni', left_at = now() WHERE id = $1", [c.id]);
    else await q.query("UPDATE users SET semester = $2 WHERE id = $1", [c.id, c.semester]);
  }
}
