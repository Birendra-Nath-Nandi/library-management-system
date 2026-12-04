/** Checks "bring the demo up to today". Run: npx tsx scripts/verify-topup.ts */
process.env.PGLITE_DIR = "memory";
process.env.AUTH_SECRET = "test-secret-test-secret-123456";
process.env.DEMO_SEED_DAYS_AGO = "45";
delete process.env.DATABASE_URL;
delete process.env.DEMO_MODE;

export {};
let fails = 0;
const t = (n: string, c: boolean, x?: unknown) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(x)); };

async function main() {
  const RealDate = Date;
  const { getDb, closeDb } = await import("@/server/db/client");
  const { withEngine } = await import("@/server/service");
  const { topUp, lastActivityAt } = await import("@/server/topup");
  const { loadState } = await import("@/server/db/repo");
  const { auditInventory } = await import("@/lib/engine/audit");
  const db = await getDb();
  const n = async (sql: string) => Number((await db.query<{ n: number }>(sql)).rows[0].n);

  const before = await lastActivityAt(db);
  const gapDays = (Date.now() - before) / 86_400_000;
  t("demo starts about 45 days behind", gapDays > 44 && gapDays < 52, gapDays);
  const loansBefore = await n("SELECT count(*)::int AS n FROM loans");
  const visitsBefore = await n("SELECT count(*)::int AS n FROM visits");
  const oldFines = await n("SELECT count(*)::int AS n FROM fines");

  const r = await withEngine("u-admin", (engine, q) => topUp(engine, q));
  t("top-up succeeds", r.ok, r);
  t("clock is restored afterwards", Date === RealDate && Math.abs(new Date().getTime() - RealDate.now()) < 5000);
  const s = r.ok ? r.data : null;
  t("adds a believable number of loans", !!s && s.issued > 600 && s.issued < 2600, s);
  t("adds returns, visits", !!s && s.returned > 400 && s.visits > 3000, s);
  t("loans grew by the issued count", (await n("SELECT count(*)::int AS n FROM loans")) === loansBefore + (s?.issued ?? -1));
  t("visits grew", (await n("SELECT count(*)::int AS n FROM visits")) === visitsBefore + (s?.visits ?? -1));
  t("nothing dated in the future", (await n("SELECT count(*)::int AS n FROM loans WHERE issued_at > now() OR returned_at > now()")) === 0 && (await n("SELECT count(*)::int AS n FROM visits WHERE entered_at > now() OR left_at > now()")) === 0 && (await n("SELECT count(*)::int AS n FROM fines WHERE created_at > now() OR resolved_at > now()")) === 0);
  t("old rows untouched: fines only grew", (await n("SELECT count(*)::int AS n FROM fines")) >= oldFines);
  t("last activity is now recent", (Date.now() - (await lastActivityAt(db))) < 3 * 86_400_000);
  t("no loans on closed days (Sundays)", (await n("SELECT count(*)::int AS n FROM loans WHERE issued_at > now() - interval '40 days' AND EXTRACT(DOW FROM issued_at AT TIME ZONE 'Asia/Kolkata') = 0")) === 0);
  const loaded = await loadState(db);
  t("inventory still consistent", auditInventory({ ...loaded.data, currentUserId: null }).length === 0, auditInventory({ ...loaded.data, currentUserId: null }).slice(0, 3));
  t("no member holds the same title twice", (await n("SELECT count(*)::int AS n FROM (SELECT user_id, book_id FROM loans WHERE returned_at IS NULL GROUP BY 1,2 HAVING count(*)>1) x")) === 0);
  t("every open loan has a copy on loan", (await n("SELECT count(*)::int AS n FROM loans l JOIN copies c ON c.id=l.copy_id WHERE l.returned_at IS NULL AND c.status <> 'on_loan'")) === 0);

  const again = await withEngine("u-admin", (engine, q) => topUp(engine, q));
  t("running it again adds almost nothing", again.ok && again.data.issued < 40, again);

  // Too far behind: refuses and says what to do
  await db.query("UPDATE loans SET issued_at = issued_at - interval '200 days', returned_at = returned_at - interval '200 days'");
  await db.query("UPDATE visits SET entered_at = entered_at - interval '200 days', left_at = left_at - interval '200 days'");
  const far = await withEngine("u-admin", (engine, q) => topUp(engine, q));
  t("a gap over four months is refused with advice", !far.ok && /db:reset/.test(far.error), far);
  await closeDb();
  console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
  process.exit(fails ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
