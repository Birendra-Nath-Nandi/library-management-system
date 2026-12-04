/**
 * server/db/repo.ts
 * Moves a whole LibraryData snapshot in and out of Postgres.
 *
 * Reads load every table; writes compare the snapshot before and after an action and send only the
 * rows that changed (insert / update / delete). That lets the business rules stay plain functions
 * over arrays while the database still gets small, targeted writes inside one transaction.
 */
import type { Queryable } from "@/server/db/client";
import { DEFAULT_SETTINGS, MAX_ACTIVITY_ENTRIES } from "@/lib/constants";
import type { LibraryData, LibrarySettings } from "@/types/library";

type Kind = "text" | "int" | "num" | "bool" | "ts" | "json";
interface Col {
  prop: string;
  col: string;
  kind: Kind;
}
interface TableSpec {
  /** key in LibraryData */
  key: Exclude<keyof LibraryData, "settings" | "currentUserId">;
  table: string;
  pk: string[]; // props
  cols: Col[];
  orderBy: string;
  limit?: number;
  /** Narrows what is loaded into the engine. History stays in the database for analytics. */
  where?: string;
  /** rows are never deleted from the database (audit trail) */
  appendOnly?: boolean;
}

const c = (prop: string, kind: Kind = "text", col?: string): Col => ({
  prop,
  kind,
  col: col ?? prop.replace(/[A-Z]/g, (m) => "_" + m.toLowerCase()),
});

/** Parents first: inserts follow this order, deletes run in reverse. */
export const TABLES: TableSpec[] = [
  {
    key: "users", table: "users", pk: ["id"], orderBy: "joined_at ASC, id ASC",
    where: "status IN ('active','suspended')",
    cols: [c("id"), c("memberCode"), c("name"), c("email"), c("role"), c("tier"), c("gender"), c("staffRole"), c("department"), c("semester", "int"), c("rollNo"), c("regNo"), c("status"), c("phone"), c("avatarUrl"), c("joinedAt", "ts"), c("leftAt", "ts"), c("annualReadingGoal", "int")],
  },
  {
    key: "books", table: "books", pk: ["id"], orderBy: "created_at DESC, id ASC",
    cols: [c("id"), c("isbn"), c("title"), c("author"), c("genre"), c("courseCodes", "json"), c("publisher"), c("publicationYear", "int"), c("synopsis"), c("pages", "int"), c("language"), c("material"), c("subject"), c("coverUrl"), c("totalCopies", "int"), c("availableCopies", "int"), c("shelfLocation", "json"), c("createdAt", "ts")],
  },
  {
    key: "copies", table: "copies", pk: ["id"], orderBy: "barcode ASC",
    cols: [c("id"), c("bookId"), c("barcode"), c("status"), c("acquiredAt", "ts")],
  },
  {
    key: "loans", table: "loans", pk: ["id"], orderBy: "issued_at DESC, id ASC",
    // open loans, loans returned in the last 60 days, and (for a member) all of their own
    where: "(returned_at IS NULL OR returned_at > now() - interval '60 days' OR user_id = $1) AND user_id IN (SELECT id FROM users WHERE status IN ('active','suspended'))",
    cols: [c("id"), c("bookId"), c("userId"), c("issuedAt", "ts"), c("dueAt", "ts"), c("returnedAt", "ts"), c("copyId"), c("issuedById", "text", "issued_by"), c("renewalCount", "int"), c("returnRequestedAt", "ts")],
  },
  {
    key: "reservations", table: "reservations", pk: ["id"], orderBy: "created_at ASC, id ASC",
    where: "(status IN ('waiting','ready') OR resolved_at > now() - interval '60 days' OR user_id = $1) AND user_id IN (SELECT id FROM users WHERE status IN ('active','suspended'))",
    cols: [c("id"), c("bookId"), c("userId"), c("createdAt", "ts"), c("status"), c("notifiedAt", "ts"), c("holdExpiresAt", "ts"), c("resolvedAt", "ts")],
  },
  {
    key: "fines", table: "fines", pk: ["id"], orderBy: "created_at DESC, id ASC",
    where: "(status = 'pending' OR resolved_at > now() - interval '90 days' OR user_id = $1) AND user_id IN (SELECT id FROM users WHERE status IN ('active','suspended'))",
    cols: [c("id"), c("userId"), c("loanId"), c("bookId"), c("amount", "num"), c("originalAmount", "num"), c("daysOverdue", "int"), c("reason"), c("status"), c("createdAt", "ts"), c("resolvedAt", "ts")],
  },
  {
    key: "reviews", table: "reviews", pk: ["id"], orderBy: "created_at DESC, id ASC",
    where: "user_id IN (SELECT id FROM users WHERE status IN ('active','suspended'))",
    cols: [c("id"), c("bookId"), c("userId"), c("rating", "int"), c("comment"), c("createdAt", "ts")],
  },
  {
    key: "wishlist", table: "wishlist", pk: ["userId", "bookId"], orderBy: "added_at DESC",
    where: "user_id IN (SELECT id FROM users WHERE status IN ('active','suspended'))",
    cols: [c("userId"), c("bookId"), c("addedAt", "ts")],
  },
  {
    key: "notifications", table: "notifications", pk: ["id"], orderBy: "created_at DESC, id ASC",
    where: "(created_at > now() - interval '45 days' OR user_id = $1) AND user_id IN (SELECT id FROM users WHERE status IN ('active','suspended'))",
    cols: [c("id"), c("userId"), c("type"), c("title"), c("message"), c("createdAt", "ts"), c("read", "bool"), c("bookId"), c("dedupeKey")],
  },
  {
    key: "activity", table: "activity", pk: ["id"], orderBy: "created_at DESC, id ASC", limit: MAX_ACTIVITY_ENTRIES, appendOnly: true,
    cols: [c("id"), c("type"), c("message"), c("createdAt", "ts"), c("actorId")],
  },
];

/* ------------------------------ value mapping ----------------------------- */

function fromDb(kind: Kind, v: unknown): unknown {
  if (v === null || v === undefined) return null;
  switch (kind) {
    case "ts":
      return v instanceof Date ? v.toISOString() : new Date(v as string).toISOString();
    case "num":
    case "int":
      return Number(v);
    case "json":
      return typeof v === "string" ? JSON.parse(v) : v;
    default:
      return v;
  }
}

function toDb(kind: Kind, v: unknown): unknown {
  if (v === undefined) return null;
  if (kind === "json") return JSON.stringify(v);
  return v;
}

/** Optional props that the app leaves off (rather than null) */
const OPTIONAL_PROPS = new Set(["bookId@notifications", "dedupeKey@notifications"]);

function rowToObject(spec: TableSpec, row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const col of spec.cols) {
    const v = fromDb(col.kind, row[col.col]);
    if (v === null && OPTIONAL_PROPS.has(`${col.prop}@${spec.table}`)) continue;
    out[col.prop] = v;
  }
  return out;
}

const keyOf = (spec: TableSpec, o: Record<string, unknown>) => spec.pk.map((p) => String(o[p])).join("\u0001");
const valuesOf = (spec: TableSpec, o: Record<string, unknown>) => spec.cols.map((col) => toDb(col.kind, o[col.prop]));

/* --------------------------------- loading -------------------------------- */

export interface Loaded {
  data: Omit<LibraryData, "currentUserId">;
  /** serialised rows as they were read, for diffing */
  snapshot: Map<string, Map<string, string>>;
  settingsJson: string;
}

/** `actorId` is whoever is acting: all of their own loans, fines and notifications are loaded even if old. */
export async function loadState(q: Queryable, actorId: string | null = null): Promise<Loaded> {
  const data: Record<string, unknown> = {};
  const snapshot = new Map<string, Map<string, string>>();
  for (const spec of TABLES) {
    const sql = `SELECT ${spec.cols.map((x) => x.col).join(", ")} FROM ${spec.table}${spec.where ? ` WHERE ${spec.where}` : ""} ORDER BY ${spec.orderBy}${spec.limit ? ` LIMIT ${spec.limit}` : ""}`;
    const { rows } = await q.query<Record<string, unknown>>(sql, spec.where?.includes("$1") ? [actorId ?? ""] : []);
    const objs = rows.map((r) => rowToObject(spec, r));
    data[spec.key] = objs;
    snapshot.set(spec.key, new Map(objs.map((o) => [keyOf(spec, o), JSON.stringify(valuesOf(spec, o))])));
  }
  const s = await q.query<{ data: LibrarySettings | string }>("SELECT data FROM settings WHERE id = 1");
  const raw = s.rows[0]?.data;
  const settings = { ...DEFAULT_SETTINGS, ...((typeof raw === "string" ? JSON.parse(raw) : raw) ?? {}) } as LibrarySettings;
  data.settings = settings;
  return { data: data as Loaded["data"], snapshot, settingsJson: JSON.stringify(settings) };
}

/* --------------------------------- saving --------------------------------- */

function upsertSql(spec: TableSpec): string {
  const cols = spec.cols.map((x) => x.col);
  const pkCols = spec.pk.map((p) => spec.cols.find((x) => x.prop === p)!.col);
  const params = spec.cols.map((x, i) => (x.kind === "json" ? `$${i + 1}::jsonb` : `$${i + 1}`));
  const updates = cols.filter((x) => !pkCols.includes(x)).map((x) => `${x} = EXCLUDED.${x}`);
  return `INSERT INTO ${spec.table} (${cols.join(", ")}) VALUES (${params.join(", ")}) ON CONFLICT (${pkCols.join(", ")}) DO ${updates.length ? `UPDATE SET ${updates.join(", ")}` : "NOTHING"}`;
}

/** Writes whatever differs between what was loaded and what the action produced. Returns the number of rows touched. */
export async function saveDiff(q: Queryable, before: Loaded, after: LibraryData): Promise<number> {
  let touched = 0;

  // inserts + updates, parents first
  for (const spec of TABLES) {
    const prev = before.snapshot.get(spec.key)!;
    const sql = upsertSql(spec);
    for (const o of after[spec.key] as unknown as Record<string, unknown>[]) {
      const vals = valuesOf(spec, o);
      if (prev.get(keyOf(spec, o)) === JSON.stringify(vals)) continue;
      await q.query(sql, vals);
      touched++;
    }
  }

  // deletes, children first
  for (const spec of [...TABLES].reverse()) {
    if (spec.appendOnly) continue;
    const prev = before.snapshot.get(spec.key)!;
    const stillThere = new Set((after[spec.key] as unknown as Record<string, unknown>[]).map((o) => keyOf(spec, o)));
    for (const k of prev.keys()) {
      if (stillThere.has(k)) continue;
      const parts = k.split("\u0001");
      const where = spec.pk.map((p, i) => `${spec.cols.find((x) => x.prop === p)!.col} = $${i + 1}`).join(" AND ");
      await q.query(`DELETE FROM ${spec.table} WHERE ${where}`, parts);
      touched++;
    }
  }

  const settingsJson = JSON.stringify(after.settings);
  if (settingsJson !== before.settingsJson) {
    await q.query("INSERT INTO settings (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data", [settingsJson]);
    touched++;
  }
  return touched;
}

/** Writes a complete snapshot into empty tables (used by the seeder), many rows per statement so large demo data loads quickly. */
export async function insertAll(q: Queryable, data: Omit<LibraryData, "currentUserId">): Promise<void> {
  for (const spec of TABLES) {
    const rows = data[spec.key] as unknown as Record<string, unknown>[];
    const chunk = Math.max(1, Math.min(1500, Math.floor(60000 / spec.cols.length)));
    const cols = spec.cols.map((x) => x.col).join(", ");
    const pkCols = spec.pk.map((p) => spec.cols.find((x) => x.prop === p)!.col).join(", ");
    for (let i = 0; i < rows.length; i += chunk) {
      const part = rows.slice(i, i + chunk);
      const params: unknown[] = [];
      const tuples = part.map((o) => {
        const vals = valuesOf(spec, o);
        const marks = vals.map((v, k) => {
          params.push(v);
          return spec.cols[k].kind === "json" ? `$${params.length}::jsonb` : `$${params.length}`;
        });
        return `(${marks.join(", ")})`;
      });
      await q.query(`INSERT INTO ${spec.table} (${cols}) VALUES ${tuples.join(", ")} ON CONFLICT (${pkCols}) DO NOTHING`, params);
    }
  }
  await q.query("INSERT INTO settings (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data", [JSON.stringify(data.settings)]);
}

export interface VisitRow {
  id: string;
  userId: string;
  enteredAt: string;
  leftAt: string | null;
}

/** Reading-room check-ins (kept outside the circulation engine). */
export async function insertVisits(q: Queryable, visits: VisitRow[]): Promise<void> {
  const chunk = 5000;
  for (let i = 0; i < visits.length; i += chunk) {
    const params: unknown[] = [];
    const tuples = visits.slice(i, i + chunk).map((v) => {
      params.push(v.id, v.userId, v.enteredAt, v.leftAt);
      const n = params.length;
      return `($${n - 3}, $${n - 2}, $${n - 1}, $${n})`;
    });
    await q.query(`INSERT INTO visits (id, user_id, entered_at, left_at) VALUES ${tuples.join(", ")}`, params);
  }
}
