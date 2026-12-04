import type { NextRequest } from "next/server";
import { getDb } from "@/server/db/client";
import { unsubscribeByToken } from "@/server/extras";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The link at the bottom of every e-mail. It works without signing in: the token is the proof. */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token.slice(0, 80) : "";
  const name = token ? await unsubscribeByToken(await getDb(), token) : null;
  return name ? json({ ok: true, name }) : json({ ok: false, error: "This link is not valid any more." }, 404);
}
