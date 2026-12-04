import { gzipSync } from "node:zlib";
import type { NextRequest } from "next/server";
import { json, sessionOf } from "@/server/http";
import { snapshotFor } from "@/server/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The first load is a few MB of JSON; compressed it is roughly a tenth of that. */
export async function GET(req: NextRequest) {
  const snap = await snapshotFor(await sessionOf(req));
  if (!(req.headers.get("accept-encoding") ?? "").includes("gzip")) return json(snap);
  const body = gzipSync(Buffer.from(JSON.stringify(snap)), { level: 6 });
  return new Response(body, {
    headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Cache-Control": "no-store", Vary: "Accept-Encoding" },
  });
}
