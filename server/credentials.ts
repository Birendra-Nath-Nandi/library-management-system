/** Password rows and session lookups. Hashes never leave this file's callers on the server. */
import { checkPassword, DUMMY_HASH, readSessionToken } from "@/server/auth";
import { getDb } from "@/server/db/client";

export interface SessionInfo {
  userId: string;
  role: "admin" | "member";
  tokenVersion: number;
  mustChange: boolean;
}

interface Row {
  id: string;
  role: "admin" | "member";
  password_hash: string;
  token_version: number;
  must_change: boolean;
}

const SELECT = "SELECT u.id, u.role, c.password_hash, c.token_version, c.must_change FROM users u JOIN credentials c ON c.user_id = u.id";

/** Checks a roll number or email, and a password. Returns the session details, or null. Takes the same time either way. */
export async function authenticateRow(identifier: string, password: string): Promise<SessionInfo | null> {
  const db = await getDb();
  // Students sign in with their university roll number, everyone else with an email address
  const id = identifier.trim().replace(/\s+/g, "");
  const { rows } = await db.query<Row>(`${SELECT} WHERE (u.email <> '' AND lower(u.email) = lower($1)) OR (u.roll_no <> '' AND u.roll_no = $1)`, [id]);
  const row = rows[0];
  const ok = await checkPassword(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) return null;
  return { userId: row.id, role: row.role, tokenVersion: row.token_version, mustChange: row.must_change };
}

/** Turns a cookie value into a live session, or null when it is missing, forged, expired or revoked. */
export async function sessionFromToken(token: string | undefined): Promise<SessionInfo | null> {
  const t = await readSessionToken(token);
  if (!t) return null;
  const db = await getDb();
  const { rows } = await db.query<Row>(`${SELECT} WHERE u.id = $1`, [t.userId]);
  const row = rows[0];
  if (!row || row.token_version !== t.tokenVersion) return null;
  return { userId: row.id, role: row.role, tokenVersion: row.token_version, mustChange: row.must_change };
}
