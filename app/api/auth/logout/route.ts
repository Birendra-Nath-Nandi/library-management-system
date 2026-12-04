import { NextResponse, type NextRequest } from "next/server";
import { clearSession, noStore, sameOrigin } from "@/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false }, { status: 403 });
  const res = NextResponse.json({ ok: true }, { headers: noStore });
  clearSession(res, req);
  return res;
}
