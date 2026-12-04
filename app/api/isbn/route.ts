import type { NextRequest } from "next/server";
import { isValidIsbn } from "@/lib/isbn";
import { normalizeIsbn } from "@/lib/schemas";
import { json, sessionOf } from "@/server/http";
import { fetchBookByIsbn } from "@/server/isbn-lookup";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** Librarians only, so this can't be used as a free proxy by strangers. */
export async function GET(req: NextRequest) {
  const session = await sessionOf(req);
  if (!session || session.role !== "admin") return json({ ok: false, error: "Only librarians can look up books." }, 403);
  const isbn = normalizeIsbn(req.nextUrl.searchParams.get("isbn") ?? "");
  if (!isValidIsbn(isbn)) return json({ ok: false, error: "That isn't a valid ISBN." }, 400);
  return json(await fetchBookByIsbn(isbn));
}
