import { NextResponse, type NextRequest } from "next/server";
import { fail } from "@/lib/engine/actions";
import { signSession } from "@/server/auth";
import { json, noStore, sameOrigin, sessionOf, setSession } from "@/server/http";
import { runAction } from "@/server/run-action";
import { snapshotFor } from "@/server/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: { name: string } }) {
  if (!sameOrigin(req)) return json({ result: fail("Request blocked.") }, 403);

  const session = await sessionOf(req);
  if (!session) return json({ result: fail("Please sign in again."), snapshot: await snapshotFor(null) }, 401);

  const input = (await req.json().catch(() => null)) as { args?: unknown } | null;
  const outcome = await runAction(session, params.name, input?.args);
  if (outcome.status !== 200) return json({ result: outcome.result }, outcome.status);

  // Reply with what changed, as this person is allowed to see it (a full snapshot only after a demo reset)
  const current = outcome.tokenVersion !== undefined ? { ...session, tokenVersion: outcome.tokenVersion, mustChange: false } : session;
  const body = outcome.reload ? { result: outcome.result, snapshot: await snapshotFor(current) } : { result: outcome.result, patch: outcome.patch ?? {} };
  const res = NextResponse.json(body, { headers: noStore });
  if (outcome.tokenVersion !== undefined) setSession(res, req, await signSession(session.userId, outcome.tokenVersion));
  return res;
}
