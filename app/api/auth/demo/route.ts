import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { DEMO_ADMIN_ID, DEMO_MEMBER_ID } from "@/lib/constants";
import { signSession } from "@/server/auth";
import { sessionFromToken } from "@/server/credentials";
import { getDb } from "@/server/db/client";
import { isDemoMode } from "@/server/env";
import { json, noStore, sameOrigin, setSession } from "@/server/http";
import { snapshotFor } from "@/server/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Demo mode only: sign in as the sample librarian or the sample student with one click. */
export async function POST(req: NextRequest) {
  if (!isDemoMode()) return json({ ok: false, error: "Not available." }, 404);
  if (!sameOrigin(req)) return json({ ok: false, error: "Request blocked." }, 403);
  const parsed = z.object({ role: z.enum(["admin", "member", "faculty"]) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ ok: false, error: "Choose a role." }, 400);

  const db = await getDb();
  let userId = parsed.data.role === "admin" ? DEMO_ADMIN_ID : DEMO_MEMBER_ID;
  if (parsed.data.role === "faculty") {
    // A computer science lecturer with borrowing history, so the portal has something to show
    const pick = await db.query<{ id: string }>(
      `SELECT u.id FROM users u LEFT JOIN loans l ON l.user_id = u.id
       WHERE u.tier = 'Faculty' AND u.role = 'member' AND u.status = 'active'
       GROUP BY u.id, u.department ORDER BY (u.department = 'CSE') DESC, count(l.id) DESC, u.id LIMIT 1`
    );
    if (!pick.rows[0]) return json({ ok: false, error: "No college staff account is available." }, 404);
    userId = pick.rows[0].id;
  }
  const { rows } = await db.query<{ token_version: number }>("SELECT token_version FROM credentials WHERE user_id = $1", [userId]);
  if (!rows[0]) return json({ ok: false, error: `No ${parsed.data.role} account is available.` }, 404);

  const token = await signSession(userId, rows[0].token_version);
  const session = await sessionFromToken(token);
  const res = NextResponse.json({ ok: true, snapshot: await snapshotFor(session) }, { headers: noStore });
  setSession(res, req, token);
  return res;
}
