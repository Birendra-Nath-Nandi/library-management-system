import type { NextRequest } from "next/server";
import { getDb } from "@/server/db/client";
import { json, sessionOf } from "@/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export interface CopyRow {
  id: string;
  bookId: string;
  barcode: string;
  status: "available" | "on_loan" | "lost" | "damaged" | "withdrawn";
  acquiredAt: string;
  borrowerId: string | null;
  borrowerName: string | null;
  dueAt: string | null;
  loanId: string | null;
}

const SELECT = `SELECT c.id, c.book_id, c.barcode, c.status, c.acquired_at, l.id AS loan_id, l.user_id, u.name AS borrower, l.due_at
  FROM copies c LEFT JOIN loans l ON l.copy_id = c.id AND l.returned_at IS NULL LEFT JOIN users u ON u.id = l.user_id`;

/** Librarian only. ?bookId=… lists every copy of a title; ?barcode=… finds one copy. */
export async function GET(req: NextRequest) {
  const session = await sessionOf(req);
  if (!session) return json({ error: "Sign in first." }, 401);
  if (session.role !== "admin") return json({ error: "Only library staff can see copies." }, 403);
  const bookId = req.nextUrl.searchParams.get("bookId");
  const barcode = req.nextUrl.searchParams.get("barcode")?.trim().toUpperCase();
  if (!bookId && !barcode) return json({ error: "Give a bookId or a barcode." }, 400);
  const db = await getDb();
  const { rows } = bookId
    ? await db.query<Record<string, string | null>>(`${SELECT} WHERE c.book_id = $1 ORDER BY c.barcode LIMIT 500`, [bookId])
    : await db.query<Record<string, string | null>>(`${SELECT} WHERE c.barcode = $1`, [barcode]);
  const copies: CopyRow[] = rows.map((r) => ({
    id: String(r.id), bookId: String(r.book_id), barcode: String(r.barcode), status: r.status as CopyRow["status"], acquiredAt: new Date(String(r.acquired_at)).toISOString(),
    borrowerId: r.user_id ?? null, borrowerName: r.borrower ?? null, dueAt: r.due_at ? new Date(String(r.due_at)).toISOString() : null, loanId: r.loan_id ?? null,
  }));
  return json({ copies });
}
