import type { NextRequest } from "next/server";
import { z } from "zod";
import { json, sessionOf } from "@/server/http";
import { defaultFilters, runAnalytics } from "@/server/analytics";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Query = z.object({
  from: day.optional(),
  to: day.optional(),
  dept: z.enum(["all", "CSE", "ECE", "EE", "ME", "CE"]).default("all"),
  year: z.enum(["all", "1", "2", "3", "4"]).default("all"),
  who: z.enum(["all", "students", "faculty"]).default("all"),
});

/** Librarian only. Returns the analytics report for the chosen dates and groups. */
export async function GET(req: NextRequest) {
  const session = await sessionOf(req);
  if (!session) return json({ error: "Sign in first." }, 401);
  if (session.role !== "admin") return json({ error: "Only library staff can see analytics." }, 403);
  const parsed = Query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) return json({ error: "Those filters are not valid." }, 400);
  const base = defaultFilters();
  const filters = { ...base, ...parsed.data, from: parsed.data.from ?? base.from, to: parsed.data.to ?? base.to };
  if (filters.from > filters.to) return json({ error: "The start date is after the end date." }, 400);
  return json(await runAnalytics(filters));
}
