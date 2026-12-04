import type { NextRequest } from "next/server";
import { getDb } from "@/server/db/client";
import { getEmailPref, listNotices, listOutbox, listRequests, planRollover, roomState } from "@/server/extras";
import { json, sessionOf } from "@/server/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Reads for the extra features. Members see only their own rows; the librarian and assistant see everything. */
export async function GET(req: NextRequest, { params }: { params: { what: string } }) {
  const session = await sessionOf(req);
  if (!session) return json({ error: "Sign in first." }, 401);
  const db = await getDb();
  const staff = session.role === "admin";
  switch (params.what) {
    case "prefs": return json(await getEmailPref(db, session.userId));
    case "notices": return json(await listNotices(db, staff && req.nextUrl.searchParams.get("all") === "1"));
    case "requests": return json(await listRequests(db, staff ? {} : { userId: session.userId }));
    case "outbox": return json(await listOutbox(db, staff ? {} : { userId: session.userId }));
    case "room": return staff ? json(await roomState(db)) : json({ error: "Only library staff can see the reading room." }, 403);
    case "rollover": {
      if (!staff) return json({ error: "Only library staff can see that." }, 403);
      const { changes, ...counts } = await planRollover(db);
      void changes;
      return json(counts);
    }
    default: return json({ error: "Not found." }, 404);
  }
}
