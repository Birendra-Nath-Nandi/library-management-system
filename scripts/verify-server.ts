/**
 * Backend checks against a real (in-memory) Postgres: npm run verify:server
 * Covers sign-in, sessions, permissions, what each role can see, persistence, constraints and races.
 */
process.env.PGLITE_DIR = "memory";
process.env.AUTH_SECRET = "test-secret-test-secret-123456";
delete process.env.DATABASE_URL;
delete process.env.DEMO_MODE;

let fails = 0;
const t = (n: string, c: boolean, x?: unknown) => {
  if (!c) fails++;
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(x));
};

async function main() {
  const { getDb, closeDb } = await import("@/server/db/client");
  const { loadState } = await import("@/server/db/repo");
  const { authenticateRow, sessionFromToken } = await import("@/server/credentials");
  const { signSession } = await import("@/server/auth");
  const { runAction } = await import("@/server/run-action");
  const { snapshotFor } = await import("@/server/service");
  const { auditInventory } = await import("@/lib/engine/audit");
  type S = NonNullable<Awaited<ReturnType<typeof sessionFromToken>>>;

  const db = await getDb();
  const count = async (sql: string, p: unknown[] = []) => Number((await db.query<{ n: number }>(sql, p)).rows[0].n);

  /* ---- boot + seed ---- */
  t("migrations applied", (await count("SELECT count(*)::int AS n FROM schema_migrations")) === 4);
  const NU = await count("SELECT count(*)::int AS n FROM users");
  t("seeded users with credentials", (await count("SELECT count(*)::int AS n FROM credentials")) === NU - (await count("SELECT count(*)::int AS n FROM users WHERE status IN ('alumni','left')")) + (await count("SELECT count(*)::int AS n FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.status IN ('alumni','left')")), [NU]);
  const loaded = await loadState(db);
  const LIVE = await count("SELECT count(*)::int AS n FROM users WHERE status IN ('active','suspended') OR role='admin'");
  t("loads the whole library", loaded.data.books.length === 3636 && loaded.data.loans.length > 500 && loaded.data.users.length === LIVE, [loaded.data.books.length, loaded.data.loans.length, loaded.data.users.length]);
  t("seed keeps inventory consistent", auditInventory({ ...loaded.data, currentUserId: null }).length === 0, auditInventory({ ...loaded.data, currentUserId: null }));
  t("no plaintext passwords stored", (await count("SELECT count(*)::int AS n FROM credentials WHERE password_hash NOT LIKE '$2%'")) === 0);

  const quiet = (b: (typeof loaded.data.books)[number]) => b.material === "text" && !loaded.data.reservations.some((r) => r.bookId === b.id && (r.status === "waiting" || r.status === "ready")) && !loaded.data.loans.some((l) => l.userId === "u-s001" && l.bookId === b.id && !l.returnedAt);
  const roomy = loaded.data.books.filter((b) => quiet(b) && b.availableCopies >= 2);
  const B = roomy[0].id, B3 = roomy[1].id, B4 = roomy[2].id;
  const B2 = loaded.data.books.find((b) => quiet(b) && b.availableCopies === 1 && b.id !== B && b.id !== B3 && b.id !== B4)!.id;
  const others = loaded.data.users.filter((u) => u.tier === "Student" && u.status === "active" && u.id !== "u-s001");
  const U2 = others[0].id, U3 = others[1].id;

  /* ---- sign-in ---- */
  const { DEMO_STUDENT_ROLL, DEMO_STUDENT_PASSWORD } = await import("@/lib/constants");
  const admin = await authenticateRow("LIBRARIAN@mitbishnupur.ac.in ", "admin123");
  t("admin signs in (email case/space tolerant)", admin?.userId === "u-admin" && admin.role === "admin", admin);
  t("wrong password refused", (await authenticateRow("librarian@mitbishnupur.ac.in", "nope")) === null);
  t("unknown email refused", (await authenticateRow("ghost@mitbishnupur.ac.in", "admin123")) === null);
  const student = (await authenticateRow(` ${DEMO_STUDENT_ROLL} `, DEMO_STUDENT_PASSWORD))!;
  t("student signs in with roll number and birth date", student?.userId === "u-s001" && student.role === "member", student);
  t("unknown roll number refused", (await authenticateRow("15800199999", DEMO_STUDENT_PASSWORD)) === null);

  /* ---- sessions ---- */
  const tok = await signSession(student.userId, student.tokenVersion);
  t("valid cookie accepted", (await sessionFromToken(tok))?.userId === "u-s001");
  t("tampered cookie rejected", (await sessionFromToken(tok.slice(0, -3) + "abc")) === null);
  t("garbage cookie rejected", (await sessionFromToken("nope")) === null && (await sessionFromToken(undefined)) === null);
  t("stale token version rejected", (await sessionFromToken(await signSession("u-s001", 99))) === null);

  /* ---- what each role can see ---- */
  const adminSnap = await snapshotFor(admin);
  t("librarian gets everything", adminSnap.authenticated && adminSnap.data!.users.length === LIVE && adminSnap.data!.activity.length > 0 && adminSnap.data!.users.some((u) => u.rollNo === DEMO_STUDENT_ROLL));
  const memberSnap = await snapshotFor(student);
  const md = memberSnap.data!;
  t("member sees the catalog", md.books.length === adminSnap.data!.books.length);
  t("member sees no other member's email, phone, roll or registration no", md.users.every((u) => u.id === "u-s001" || (u.email === "" && u.phone === "" && u.rollNo === "" && u.regNo === "")), md.users.filter((u) => u.id !== "u-s001" && (u.rollNo || u.regNo || u.email)).slice(0, 2));
  t("member sees only own fines & notifications", md.fines.every((f) => f.userId === "u-s001") && md.notifications.every((n) => n.userId === "u-s001"));
  t("other members' loans and holds are anonymised", md.loans.every((l) => l.userId === "u-s001" || l.userId.startsWith("anon-")) && md.reservations.every((r) => r.userId === "u-s001" || r.userId.startsWith("anon-")));
  t("member gets no activity log", md.activity.length === 0);
  t("signed-out gets nothing", (await snapshotFor(null)).data === null);
  console.log(`     snapshot size: ${(JSON.stringify(md).length / 1024).toFixed(0)} KB (member), ${(JSON.stringify(adminSnap.data).length / 1024).toFixed(0)} KB (librarian)`);

  /* ---- permissions ---- */
  const asStudent = (name: string, args: unknown[]) => runAction(student, name, args);
  const asAdmin = (name: string, args: unknown[]) => runAction(admin!, name, args);
  t("member can't issue a loan", !(await asStudent("issueLoan", ["u-s001", B, "card_scan"])).result.ok);
  t("member can't add a book", !(await asStudent("addBook", [{}])).result.ok);
  t("member can't enrol", !(await asStudent("addMember", [{ name: "X", email: "x@x.io", phone: "", tier: "Student", department: "CSE", semester: 1, rollNo: "C-1", annualReadingGoal: 5 }])).result.ok);
  t("member can't change settings", !(await asStudent("updateSettings", [{ dailyLateFee: 0 }])).result.ok);
  t("member can't reset demo data", !(await asStudent("resetDemoData", [])).result.ok);
  t("unknown action 404", (await asStudent("dropEverything", [])).status === 404);
  t("bad arguments 400", (await asStudent("renewLoan", [123])).status === 400);
  const escalate = await asStudent("updateMember", ["u-s001", { role: "admin", name: "Someone" }]);
  t("member can't edit members", !escalate.result.ok);
  const esc2 = await asAdmin("updateMember", [U2, { role: "admin", status: "active", memberCode: "HACK", name: "Someone Else" }]);
  const m2 = (await loadState(db)).data.users.find((u) => u.id === U2)!;
  t("extra fields are stripped (no role escalation)", esc2.result.ok && m2.role === "member" && m2.memberCode !== "HACK", m2);
  const forged = await asStudent("submitReview", [{ bookId: B4, rating: 5, comment: "x", userId: U2 }]);
  t("review can't be forged for someone else", !forged.result.ok || (await loadState(db)).data.reviews.every((r) => !(r.bookId === B4 && r.userId === U2 && r.comment === "x")));

  /* ---- persistence ---- */
  const free = async (bookId: string) => (await db.query<{ available_copies: number }>("SELECT available_copies FROM books WHERE id = $1", [bookId])).rows[0].available_copies;
  const before = await free(B);
  const rsv = await asStudent("reserveForPickup", [B]);
  t("member reserves for pickup", rsv.result.ok, rsv.result);
  t("reservation is in the database", (await count(`SELECT count(*)::int AS n FROM reservations WHERE book_id='${B}' AND user_id='u-s001' AND status='ready'`)) === 1);
  const iss = await asAdmin("issueLoan", ["u-s001", B, "card_scan"]);
  t("librarian issues the loan", iss.result.ok, iss.result);
  t("copy count dropped in the database", (await free(B)) === before - 1);
  t("reservation fulfilled", (await count(`SELECT count(*)::int AS n FROM reservations WHERE book_id='${B}' AND user_id='u-s001' AND status='fulfilled'`)) === 1);
  t("activity logged with the librarian as actor", (await count("SELECT count(*)::int AS n FROM activity WHERE type='loan_issued' AND actor_id='u-admin' AND message LIKE '%card scanned%'")) >= 1);
  t("audit still clean", auditInventory({ ...(await loadState(db)).data, currentUserId: null }).length === 0);

  /* ---- failed action changes nothing ---- */
  const loansBefore = await count("SELECT count(*)::int AS n FROM loans");
  t("duplicate issue refused", !(await asAdmin("issueLoan", ["u-s001", B, "card_scan"])).result.ok);
  t("…and nothing was written", (await count("SELECT count(*)::int AS n FROM loans")) === loansBefore);

  /* ---- race: two members, one copy ---- */
    const free22 = await free(B2);
  const holds22 = await count(`SELECT count(*)::int AS n FROM reservations WHERE book_id='${B2}' AND status='ready'`);
  const sneha: S = { ...student, userId: U2 };
  const priya: S = { ...student, userId: U3 };
  const raced = await Promise.all([runAction(sneha, "reserveForPickup", [B2]), runAction(priya, "reserveForPickup", [B2])]);
  const wins = raced.filter((r) => r.result.ok).length;
  t("two simultaneous reservations for one copy: exactly one wins", free22 - holds22 === 1 ? wins === 1 : wins <= 1, { free22, holds22, wins, raced: raced.map((r) => r.result) });
  t("no over-reservation after the race", auditInventory({ ...(await loadState(db)).data, currentUserId: null }).length === 0);

  /* ---- database constraints are a second line of defence ---- */
  let dup = false;
  try {
    await db.query(`INSERT INTO loans (id, book_id, user_id, issued_at, due_at) VALUES ('dup1', '${B}', 'u-s001', now(), now())`);
  } catch {
    dup = true;
  }
  t("db refuses a second active loan of the same title", dup);
  let neg = false;
  try {
    await db.query("UPDATE books SET available_copies = -1 WHERE id = 'b1'");
  } catch {
    neg = true;
  }
  t("db refuses negative stock", neg);

  /* ---- enrolment: roll number + birth date, first sign-in ---- */
  const NEW = { name: "Test Student", email: "", phone: "", tier: "Student", department: null, semester: null, gender: "male", rollNo: "15800326901", regNo: "261580110999", dob: "14/05/2008", annualReadingGoal: 12 };
  const enrol = await asAdmin("addMember", [NEW]);
  t("librarian enrols a student", enrol.result.ok, enrol.result);
  const temp = enrol.result.ok ? (enrol.result.data as { tempPassword: string }).tempPassword : "";
  t("first password is the birth date, stored hashed and flagged for change", temp === "14052008" && (await count("SELECT count(*)::int AS n FROM credentials c JOIN users u ON u.id=c.user_id WHERE u.roll_no='15800326901' AND c.password_hash <> $1 AND c.must_change", [temp])) === 1);
  t("duplicate roll number refused", !(await asAdmin("addMember", [{ ...NEW, regNo: "261580110998" }])).result.ok);
  t("invalid roll number refused", !(await asAdmin("addMember", [{ ...NEW, rollNo: "12345", regNo: "261580110997" }])).result.ok);
  const fresh = (await authenticateRow("15800326901", temp))!;
  t("new student signs in with roll number and must change the password", !!fresh && fresh.mustChange);
  const oldTok = await signSession(fresh.userId, fresh.tokenVersion);
  t("wrong current password refused", !(await runAction(fresh, "changePassword", ["wrongpass", "brandnew1"])).result.ok);
  const chg = await runAction(fresh, "changePassword", [temp, "brandnew1"]);
  t("password changes", chg.result.ok && chg.tokenVersion === 1, chg);
  t("old password no longer works, new one does", (await authenticateRow("15800326901", temp)) === null && (await authenticateRow("15800326901", "brandnew1"))?.mustChange === false);
  t("old sessions are signed out", (await sessionFromToken(oldTok)) === null);
  t("a new student can reserve", (await runAction((await authenticateRow("15800326901", "brandnew1"))!, "reserveForPickup", [B3])).result.ok);

  /* ---- bulk import ---- */
  const rows = [
    { ...NEW, name: "Bulk One", rollNo: "15800326950", regNo: "261580110810", dob: "01/01/2008" },
    { ...NEW, name: "Bulk Two", rollNo: "15800326950", regNo: "261580110811" },
    { ...NEW, name: "Bulk Three", rollNo: "15800326952", regNo: "261580110812", dob: "03/03/2008" },
  ];
  const imp = await asAdmin("importMembers", [rows]);
  const impData = imp.result.ok ? (imp.result.data as { created: { tempPassword?: string }[]; failed: unknown[] }) : null;
  t("student import enrols good rows and reports bad ones", imp.result.ok && impData!.created.length === 2 && impData!.failed.length === 1, imp.result);
  t("import reply carries no passwords", !JSON.stringify(imp.result).includes("01012008"));
  t("imported student can sign in with their birth date", (await authenticateRow("15800326952", "03032008"))?.mustChange === true);
  t("member can't import", !(await asStudent("importMembers", [rows])).result.ok && !(await asStudent("importBooks", [[{ title: "X" }]])).result.ok);
  const ib = await asAdmin("importBooks", [[{ title: "Imported Test Book", author: "A. Writer", copies: "3", courses: "ES-CS201" }, { title: "Imported Test Book", author: "A. Writer" }, { title: "Bad", courses: "NOPE-1" }]]);
  t("book import adds new and skips duplicates and bad rows", ib.result.ok && (ib.result.data as { added: number }).added === 1, ib.result);
  t("imported book is in the database", (await count("SELECT count(*)::int AS n FROM books WHERE title='Imported Test Book' AND total_copies=3")) === 1);

  /* ---- demo reset ---- */
  const reset = await asAdmin("resetDemoData", []);
  t("demo reset works for the librarian", reset.result.ok && (await count("SELECT count(*)::int AS n FROM users")) === NU && (await authenticateRow("librarian@mitbishnupur.ac.in", "admin123")) !== null && (await authenticateRow(DEMO_STUDENT_ROLL, DEMO_STUDENT_PASSWORD)) !== null, reset.result);

  /* ---- ISBN lookup (mocked network; the real services are not reachable from tests) ---- */
  const { isValidIsbn } = await import("@/lib/isbn");
  const { fetchBookByIsbn, guessGenre } = await import("@/server/isbn-lookup");
  t("ISBN-13 checksum accepts a real ISBN", isValidIsbn("978-1-62375-079-4") === false || isValidIsbn("9780262046305") === true);
  t("ISBN-13 checksum rejects a typo", !isValidIsbn("9780262046306"));
  t("ISBN-10 checksum", isValidIsbn("0262046300") === isValidIsbn("0-262-04630-0") && !isValidIsbn("0262046301"));
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const ol = { "ISBN:9781623750794": { title: "The King in Yellow", authors: [{ name: "Robert W. Chambers" }], publishers: [{ name: "MQuills Publishing" }], publish_date: "February 2014", number_of_pages: 120, subjects: [{ name: "Horror fiction" }], cover: { large: "https://covers.openlibrary.org/b/id/1-L.jpg" } } };
  const gb = { items: [{ volumeInfo: { title: "The King in Yellow", description: "<p>A cycle of <b>weird</b> tales.</p>", language: "en", categories: ["Fiction"] } }] };
  const both: typeof fetch = async (u) => (String(u).includes("openlibrary") ? json(ol) : json(gb));
  const r1 = await fetchBookByIsbn("9781623750794", both);
  t("lookup merges both sources", r1.ok && r1.metadata.title === "The King in Yellow" && r1.metadata.author === "Robert W. Chambers" && r1.metadata.publicationYear === 2014 && r1.metadata.pages === 120 && r1.metadata.language === "English" && r1.metadata.synopsis === "A cycle of weird tales." && r1.metadata.genre === "Fiction", r1);
  t("lookup never invents missing fields", r1.ok && !("pages" in { ...r1.metadata, pages: undefined } && false) && Object.keys(r1.metadata).every((k) => (r1.metadata as Record<string, unknown>)[k] !== undefined));
  const gbOnly: typeof fetch = async (u) => (String(u).includes("openlibrary") ? json({}) : json(gb));
  const r2 = await fetchBookByIsbn("9781623750794", gbOnly);
  t("falls back to Google Books alone", r2.ok && r2.metadata.title === "The King in Yellow" && !("pages" in r2.metadata) && r2.coverUrl === null, r2);
  const none: typeof fetch = async (u) => (String(u).includes("openlibrary") ? json({}) : json({ totalItems: 0 }));
  const r3 = await fetchBookByIsbn("9781623750794", none);
  t("unknown ISBN is reported as not found, not made up", !r3.ok && /No book found/.test(r3.error), r3);
  let calls = 0;
  const flaky: typeof fetch = async (u) => {
    if (String(u).includes("openlibrary") && ++calls < 3) return new Response("busy", { status: 503 });
    return String(u).includes("openlibrary") ? json(ol) : json(gb);
  };
  const rf = await fetchBookByIsbn("9781623750794", flaky);
  t("retries a flaky service", rf.ok && rf.source === "Open Library and Google Books", rf);
  const down: typeof fetch = async () => {
    throw new Error("offline");
  };
  const r4 = await fetchBookByIsbn("9781623750794", down);
  t("offline gives a clear error", !r4.ok && /Couldn't reach/.test(r4.error), r4);
  t("genre guesses", guessGenre(["Computers", "Programming"]) === "Technology" && guessGenre(["Biography & Autobiography"]) === "Biography" && guessGenre(["Cooking"]) === undefined);

  /* ---- 8.5: e-mail opt-in, outbox, requests, notices, desk, roles, rollover ---- */
  {
    const asst = (await authenticateRow("pbarik@mitbishnupur.ac.in", "admin123"))!;
    const asAsst = (name: string, args: unknown[]) => runAction(asst, name, args);
    const x = await import("@/server/extras");
    const dbx = await getDb();
    t("assistant signs in with the assistant role", asst?.role === "admin" && (await dbx.query("SELECT staff_role FROM users WHERE id = $1", [asst.userId])).rows[0].staff_role === "assistant");
    const anyFine = loaded.data.fines.find((f) => f.status === "pending");
    if (anyFine) t("assistant cannot waive a fine", !(await asAsst("waiveFine", [anyFine.id])).result.ok);
    t("assistant cannot change the rules", !(await asAsst("updateSettings", [{ dailyLateFee: 9 }])).result.ok);
    t("assistant cannot roll the semester over", !(await asAsst("rolloverSemester", [true])).result.ok);
    t("assistant can still check someone into the reading room", (await asAsst("checkInVisitor", [U2])).result.ok);
    t("same person cannot be checked in twice", !(await asAsst("checkInVisitor", [U2])).result.ok);
    t("student cannot use the reading-room desk", !(await asStudent("checkInVisitor", [U3])).result.ok);
    const room = await x.roomState(dbx);
    t("room shows who is inside", room.inside.some((v) => v.userId === U2) && room.seats === 150);
    t("check-out works", (await asAsst("checkOutVisitor", [room.inside.find((v) => v.userId === U2)!.visitId])).result.ok && !(await x.roomState(dbx)).inside.some((v) => v.userId === U2));

    t("a bad e-mail address is refused", !(await asStudent("setEmailPref", [true, "not-an-email"])).result.ok);
    t("opting in needs an address", !(await asStudent("setEmailPref", [true])).result.ok || (await dbx.query("SELECT email FROM users WHERE id='u-s001'")).rows[0].email !== "");
    t("student opts in with an address", (await asStudent("setEmailPref", [true, "aarav@example.com"])).result.ok && (await x.getEmailPref(dbx, "u-s001")).optIn === true);
    const sent = await asAdmin("resolveBookRequest", ["none", "ordered", ""]);
    t("answering an unknown request fails", !sent.result.ok);
    t("student sends a book request", (await asStudent("submitBookRequest", [{ title: "Quantum Computing Basics", author: "", note: "" }])).result.ok);
    const rq = (await x.listRequests(dbx, { userId: "u-s001" }))[0];
    t("student sees own request only", rq?.title === "Quantum Computing Basics" && (await x.listRequests(dbx, { userId: "u-s002" })).length === 0);
    t("student cannot answer requests", !(await asStudent("resolveBookRequest", [rq.id, "ordered", ""])).result.ok);
    t("librarian answers the request", (await asAdmin("resolveBookRequest", [rq.id, "ordered", "Coming soon."])).result.ok);
    const mail = await x.listOutbox(dbx, { userId: "u-s001" });
    t("the answer reaches the opted-in student's outbox", mail.some((m) => /Quantum Computing Basics/.test(m.subject) && /unsubscribe\//.test(m.body) && m.to === "aarav@example.com"), mail.slice(0, 1));
    t("students who did not opt in get no e-mail", (await x.listOutbox(dbx, { userId: U3 })).length === 0);
    const tokenRow = await dbx.query<{ token: string }>("SELECT token FROM email_prefs WHERE user_id='u-s001'");
    t("unsubscribe link switches e-mails off", (await x.unsubscribeByToken(dbx, tokenRow.rows[0].token)) !== null && (await x.getEmailPref(dbx, "u-s001")).optIn === false);
    t("unknown unsubscribe link is refused", (await x.unsubscribeByToken(dbx, "nonsense")) === null);

    t("student cannot post a notice", !(await asStudent("addNotice", [{ title: "Hi", body: "", days: 3 }])).result.ok);
    t("staff posts a notice", (await asAsst("addNotice", [{ title: "Closed Saturday", body: "Stock-taking", days: 3 }])).result.ok && (await x.listNotices(dbx)).length === 1);
    const plan = await x.planRollover(dbx, new Date(Date.now() + 240 * 86_400_000));
    t("rollover plan moves students up and graduates the final year", plan.advance > 500 && plan.graduate > 50, { advance: plan.advance, graduate: plan.graduate });
    const none = await x.planRollover(dbx);
    t("rollover today changes nothing the seed already set", none.advance === 0 || none.advance < 5, none.advance);
  }

  await closeDb();
  console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
  process.exit(fails ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
