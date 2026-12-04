/**
 * Opening the database at startup means a bad setup (missing ADMIN_EMAIL, unreachable DATABASE_URL...)
 * stops the server with a clear message instead of failing on the first sign-in.
 */
import { getDb } from "@/server/db/client";

getDb()
  .then(async () => {
    console.log(`[database] ready (${process.env.DATABASE_URL ? "Postgres" : "PGlite"}, ${process.env.DEMO_MODE === "false" ? "production" : "demo"} mode)`);
    if (process.env.DEMO_MODE === "false") return;
    // Demo mode: catch the library up to today so it never looks stale after a few days away
    try {
      const { withEngine } = await import("@/server/service");
      const { topUp } = await import("@/server/topup");
      const { DEMO_ADMIN_ID } = await import("@/lib/constants");
      const r = await withEngine(DEMO_ADMIN_ID, (engine, q) => topUp(engine, q));
      console.log(`[demo] ${r.ok ? r.message ?? "up to date" : r.error}`);
    } catch (err) {
      console.error("[demo] could not bring the demo up to today:", err instanceof Error ? err.message : err);
    }
  })
  .catch((err: unknown) => {
    console.error(`\n[database] ${err instanceof Error ? err.message : err}\n`);
    process.exit(1);
  });
