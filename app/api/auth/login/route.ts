import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { signSession } from "@/server/auth";
import { authenticateRow } from "@/server/credentials";
import { clientIp, json, noStore, sameOrigin, setSession } from "@/server/http";
import { clearAttempts, tooManyAttempts } from "@/server/rate-limit";
import { snapshotFor } from "@/server/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const body = z.object({ email: z.string().max(200), password: z.string().max(200) });

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ ok: false, error: "Request blocked." }, 403);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ ok: false, error: "Enter your email and password." }, 400);
  const { email, password } = parsed.data;

  const key = `${clientIp(req)}|${email.trim().toLowerCase()}`;
  if (tooManyAttempts(key)) return json({ ok: false, error: "Too many attempts. Wait a few minutes and try again." }, 429);

  const session = await authenticateRow(email, password);
  if (!session) return json({ ok: false, error: "Incorrect email or password." }, 401);
  clearAttempts(key);

  const snapshot = await snapshotFor(session);
  const res = NextResponse.json({ ok: true, snapshot }, { headers: noStore });
  setSession(res, req, await signSession(session.userId, session.tokenVersion));
  return res;
}
