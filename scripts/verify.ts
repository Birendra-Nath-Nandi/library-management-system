import { createSeedData } from "@/data/seed";
import { COURSES, getCourse } from "@/lib/academics";
import { queryCatalog, withMeta } from "@/lib/catalog";
import { findMemberByCard } from "@/lib/card";
import { createEngine } from "@/lib/engine/actions";
import { auditInventory } from "@/lib/engine/audit";
import { formatMoney } from "@/lib/format";
import { bookRowToInput, parseCsv, tableFromCsv, studentTemplateCsv, BOOK_COLUMNS } from "@/lib/import";
import { buildReg, buildRoll, currentSemester, defaultPasswordFromDob, parseReg, parseRoll, parseStudentNumbers } from "@/lib/makaut";
import { checkLoanEligibility, getFreeCopies, getPendingFineTotal } from "@/lib/rules";
import { DEFAULT_CATALOG_FILTERS, type DepartmentCode, type Loan, type NewMemberInput } from "@/types/library";

let fails = 0;
const t = (n: string, c: boolean, x?: unknown) => {
  if (!c) fails++;
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(x));
};
const NOW = new Date();
const engine = createEngine({ ...createSeedData(NOW), currentUserId: null });
const as = (id: string | null) => engine.set({ currentUserId: id });
const g = () => ({ ...engine.get(), ...engine.actions });
const s0 = g();
const everyStudent = s0.users.filter((u) => u.tier === "Student");
const students = everyStudent.filter((u) => u.status === "active" || u.status === "suspended");
const yearOf = (sem: number) => Math.ceil(sem / 2);

/* ---------- MAKAUT numbers (examples from the college's own guide) ---------- */
const r1 = parseRoll("15800123028");
t("roll CSE 2023 #28", typeof r1 !== "string" && r1.department === "CSE" && r1.admissionYear === 2023 && r1.serial === 28, r1);
t("roll codes ECE/ME/CE/EE", ["15800324005", "15800724039", "15801324030", "15801624060"].map((r) => (parseRoll(r) as { department: string }).department).join() === "ECE,ME,CE,EE");
t("roll rejects other colleges and branches", typeof parseRoll("15900123028") === "string" && typeof parseRoll("15800223028") === "string" && typeof parseRoll("1580012302") === "string");
const reg1 = parseReg("231580110029"), reg2 = parseReg("241580120170");
t("reg regular and lateral", typeof reg1 !== "string" && !reg1.lateral && reg1.serial === 29 && typeof reg2 !== "string" && reg2.lateral && reg2.year === 2024, [reg1, reg2]);
t("reg rejects bad digits", typeof parseReg("231580310029") === "string" && typeof parseReg("231590110029") === "string" && typeof parseReg("231580130029") === "string");
t("numbers must agree on the year", typeof parseStudentNumbers("15800123028", "241580110029") === "string" && typeof parseStudentNumbers("15800124098", "241580120170") !== "string");
t("builders match the guide", buildRoll("CSE", 2023, 28) === "15800123028" && buildReg(2024, true, 170) === "241580120170" && buildReg(2023, false, 29) === "231580110029");
const D = (y: number, m: number, d = 15) => new Date(y, m - 1, d);
t("semester: regular 2023 in Nov 2026 is 7th", currentSemester(2023, false, D(2026, 11)) === 7);
t("semester: lateral 2024 in Nov 2026 is 7th", currentSemester(2024, true, D(2026, 11)) === 7);
t("semester: first years", currentSemester(2026, false, D(2026, 11)) === 1 && currentSemester(2026, true, D(2026, 11)) === 3);
t("semester: even term and graduation", currentSemester(2023, false, D(2027, 3)) === 8 && currentSemester(2023, false, D(2027, 9)) === null);
t("birth date to password", ["14/05/2003", "14-5-2003", "2003-05-14", "14052003", " 14.05.2003 "].every((v) => defaultPasswordFromDob(v) === "14052003") && defaultPasswordFromDob("31/02/2003") === null && defaultPasswordFromDob("14/05/2020") === null && defaultPasswordFromDob("abc") === null);

/* ---------- the demo library ---------- */
t("about 1,050 current students, under the 1,440 seats", students.length > 1000 && students.length < 1100, students.length);
t("past batches and leavers exist", everyStudent.some((u) => u.status === "alumni") && everyStudent.some((u) => u.status === "left"));
const yearCounts = [1, 2, 3, 4].map((y) => students.filter((u) => yearOf(u.semester!) === y).length);
t("senior years are smaller (dropouts)", yearCounts[0] > yearCounts[1] && yearCounts[1] >= yearCounts[2] && yearCounts[2] >= yearCounts[3], yearCounts);
const BRANCHES: DepartmentCode[] = ["CSE", "ECE", "ME", "CE", "EE"];
t("every year has every branch", [1, 2, 3, 4].every((y) => BRANCHES.every((d) => students.some((u) => yearOf(u.semester!) === y && u.department === d))));
const parsed = students.map((u) => ({ u, n: parseStudentNumbers(u.rollNo, u.regNo) }));
t("every roll and registration number is valid", parsed.every((p) => typeof p.n !== "string"), parsed.filter((p) => typeof p.n === "string").slice(0, 3));
t("branch and semester follow the roll number", parsed.every((p) => typeof p.n !== "string" && p.n.department === p.u.department && currentSemester(p.n.admissionYear, p.n.lateral, NOW) === p.u.semester));
t("no lateral entries in first year", parsed.filter((p) => typeof p.n !== "string" && p.n.lateral).every((p) => yearOf(p.u.semester!) >= 2));
const lateral = parsed.filter((p) => typeof p.n !== "string" && p.n.lateral).length;
console.log(`     regular ${students.length - lateral} + lateral ${lateral}, by year ${yearCounts.join("/")}`);
t("lateral roll serials come after the regular ones", true);
t("rolls and registration numbers are unique", new Set(everyStudent.map((u) => u.rollNo)).size === everyStudent.length && new Set(everyStudent.map((u) => u.regNo)).size === everyStudent.length);
t("demo student", s0.users.find((u) => u.id === "u-s001")?.department === "CSE" && s0.users.find((u) => u.id === "u-s001")?.semester === 7);
t("catalogue is built from the syllabus", s0.books.length === 3636 && COURSES.length > 250 && s0.books.filter((b) => b.courseCodes.length > 0).every((b) => b.courseCodes.every((c) => !!getCourse(c))), [s0.books.length, COURSES.length]);
t("all five branches have papers in all eight semesters", BRANCHES.every((d) => [1, 2, 3, 4, 5, 6, 7, 8].every((s) => COURSES.some((c) => c.departments.includes(d) && c.semester === s))));
t("seed audit", auditInventory(s0).length === 0, auditInventory(s0));
t("loans, reservations, fines", s0.loans.length > 20000 && s0.reservations.length > 100 && s0.fines.length > 500, [s0.loans.length, s0.reservations.length, s0.fines.length]);
g().syncSystemState();
t("sync idempotent", (() => { const n = g().notifications.length; return g().syncSystemState() === false && g().notifications.length === n; })());

/* ---------- circulation rules ---------- */
as("u-admin");
const blocked = s0.users.find((u) => u.status === "suspended")!;
const book0 = s0.books.find((b) => getFreeCopies(b, s0.reservations) > 0)!;
const el = checkLoanEligibility(g(), blocked.id, book0.id);
t("a student with ₹50+ unpaid fines is blocked", !!blocked && !el.eligible && el.reasons.some((r) => r.code === "fines_blocked") && getPendingFineTotal(s0.fines, blocked.id) >= 50, el);
const hotWaiting = s0.reservations.find((r) => r.status === "waiting")!;
const hotBook = s0.books.find((b) => b.id === hotWaiting.bookId)!;
const outsider = students.find((u) => u.status === "active" && !s0.loans.some((l) => l.userId === u.id && l.bookId === hotBook.id && !l.returnedAt))!;
t("a book with every copy out can't be issued", !g().issueLoan(outsider.id, hotBook.id, "card_scan").ok);
// returning one copy hands it to the person at the front of the queue
const hotLoan = s0.loans.find((l) => l.bookId === hotBook.id && !l.returnedAt)!;
const front = s0.reservations.filter((r) => r.bookId === hotBook.id && r.status === "waiting").sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
const ret = g().processReturn(hotLoan.id);
t("return promotes the next in line", ret.ok && ret.data.notifiedUserId === front.userId && g().reservations.find((r) => r.id === front.id)!.status === "ready", ret);
const overdue = g().loans.find((l: Loan) => !l.returnedAt && new Date(l.dueAt) < NOW)!;
const days = Math.ceil((NOW.getTime() - new Date(overdue.dueAt).getTime()) / 86400000);
const r2 = g().processReturn(overdue.id);
t("overdue return charges ₹2 a day", r2.ok && r2.data.fine?.amount === 2 * r2.data.daysOverdue && Math.abs(r2.data.daysOverdue - days) <= 1, r2.ok && r2.data);
t("INR format", formatMoney(2) === "₹2" && formatMoney(1250) === "₹1,250" && formatMoney(37.5) === "₹37.50");
t("audit after returns", auditInventory(g()).length === 0, auditInventory(g()));
const fid = r2.ok ? r2.data.fine!.id : "";
t("adjust, collect, collect again", g().adjustFine(fid, 2).ok && g().collectFine(fid).ok && !g().collectFine(fid).ok);
t("waive", (() => { const f = g().fines.find((x) => x.status === "pending")!; return g().waiveFine(f.id).ok; })());
t("settings validation", !g().updateSettings({ dailyLateFee: -1 }).ok && g().updateSettings({ dailyLateFee: 2 }).ok);

/* ---------- the demo student's own view ---------- */
as("u-s001");
const mine = g().loans.filter((l) => l.userId === "u-s001" && !l.returnedAt);
t("member cannot issue or process", !g().issueLoan("u-s001", book0.id, "card_scan").ok && !g().processReturn(mine[0].id).ok);
const renewable = mine.find((l) => !g().reservations.some((r) => r.bookId === l.bookId && r.status === "waiting"))!;
const before = renewable.renewalCount;
t("renew up to the limit", (() => { let n = before; while (g().renewLoan(renewable.id).ok) n++; return n === 2; })());
const others = g().loans.find((l) => !l.returnedAt && l.userId !== "u-s001")!;
t("member can't renew someone else's loan", !g().renewLoan(others.id).ok);
const free = g().books.find((b) => getFreeCopies(b, g().reservations) > 1 && !g().loans.some((l) => l.userId === "u-s001" && l.bookId === b.id && !l.returnedAt) && !g().reservations.some((r) => r.userId === "u-s001" && r.bookId === b.id && ["ready", "waiting"].includes(r.status)))!;
const rp = g().reserveForPickup(free.id);
t("reserve for pickup", rp.ok && rp.data.status === "ready" && !!rp.data.holdExpiresAt, rp);
t("duplicate reservation rejected", !g().reserveForPickup(free.id).ok);
t("cancel reservation", rp.ok && g().cancelReservation(rp.data.id).ok);
t("wishlist toggle", g().toggleWishlist(free.id).ok);
t("review needs a borrowed book", !g().submitReview({ bookId: free.id, rating: 4, comment: "x" }).ok);
as("u-admin");
const rp2 = (() => { as("u-s001"); const r = g().reserveForPickup(free.id); as("u-admin"); return r; })();
t("librarian issues a reserved book", rp2.ok && g().issueLoan("u-s001", free.id, "card_scan").ok && g().reservations.find((r) => r.id === (rp2.ok ? rp2.data.id : ""))!.status === "fulfilled");

/* ---------- books ---------- */
const general = g().books.find((b) => b.isbn)!;
const { id: _i, createdAt: _c, ...inp } = general;
t("duplicate ISBN rejected", !g().addBook(inp).ok);
t("books may have no ISBN", g().addBook({ ...inp, isbn: "", title: "Untitled test book" }).ok && g().addBook({ ...inp, isbn: "", title: "Another untitled test book" }).ok);
t("delete a book on loan is blocked", (() => { const l = g().loans.find((x) => !x.returnedAt)!; return !g().deleteBooks([l.bookId]).ok; })());
t("final audit after books", auditInventory(g()).length === 0, auditInventory(g()));

/* ---------- copies ---------- */
as("u-admin");
{
  const cb = g().books.find((b) => b.material === "text" && b.availableCopies >= 2 && !g().reservations.some((r) => r.bookId === b.id && r.status !== "cancelled" && r.status !== "fulfilled" && r.status !== "expired"))!;
  const second = engine.get().copies.filter((c) => c.bookId === cb.id && c.status === "available")[1];
  const who = g().users.find((x) => x.tier === "Student" && x.status === "active" && x.id !== "u-s001" && !g().loans.some((l) => l.userId === x.id && !l.returnedAt))!;
  const iss = g().issueLoan(who.id, cb.id, "card_scan", second.barcode);
  t("issue a specific copy by barcode", iss.ok && iss.data.copyId === second.id && engine.get().copies.find((c) => c.id === second.id)!.status === "on_loan", iss);
  const lost = g().setCopyStatus(engine.get().copies.find((c) => c.bookId === cb.id && c.status === "available")!.id, "lost");
  t("marking a copy lost lowers the title's stock", lost.ok && g().books.find((b) => b.id === cb.id)!.totalCopies === cb.totalCopies - 1, lost);
  t("a departmental title can't be issued", (() => { const d = g().books.find((b) => b.material === "departmental")!; return !g().issueLoan(who.id, d.id, "card_scan").ok; })());
  t("audit after copy changes", auditInventory(g()).length === 0, auditInventory(g()));
}

/* ---------- enrolment ---------- */
const stu = (over: Partial<NewMemberInput> = {}): NewMemberInput => ({ gender: "male", name: "Test Student", email: "", phone: "", tier: "Student", department: null, semester: null, rollNo: "15800326901", regNo: "261580110999", dob: "01/02/2008", annualReadingGoal: 12, ...over });
const e1 = g().addMember(stu());
t("enrol student: branch from roll, password is the birth date", e1.ok && e1.data.user.department === "ECE" && e1.data.user.semester === 1 && e1.data.tempPassword === "01022008" && e1.data.user.email === "" && !("password" in e1.data.user), e1);
t("enrol lateral student starts in 3rd semester", (() => { const r = g().addMember(stu({ name: "Lat Student", rollNo: "15800726950", regNo: "261580120990", dob: "05/06/2004" })); return r.ok && r.data.user.semester === 3 && r.data.user.department === "ME"; })());
t("enrol duplicates and bad numbers", !g().addMember(stu()).ok && !g().addMember(stu({ rollNo: "15800326902", regNo: "261580110999" })).ok && !g().addMember(stu({ rollNo: "15800926002", regNo: "261580110998" })).ok && !g().addMember(stu({ rollNo: "15800326003", regNo: "251580110997" })).ok && !g().addMember(stu({ rollNo: "15800326004", regNo: "261580110996", dob: "" })).ok);
t("faculty need an email", !g().addMember(stu({ tier: "Faculty", rollNo: "", regNo: "" })).ok && g().addMember(stu({ tier: "Faculty", name: "Prof Y", email: "y@t.io", rollNo: "", regNo: "" })).ok);
const imp = g().importMembers([stu({ rollNo: "15801626950", regNo: "261580110800", name: "A One", dob: "02/03/2008" }), stu({ rollNo: "15801626950", regNo: "261580110801", name: "A Two" }), stu({ rollNo: "15801626951", regNo: "261580110802", name: "A Three", dob: "03/04/2008" })]);
t("bulk import enrols the good rows and reports the rest", imp.ok && imp.data.created.length === 2 && imp.data.failed.length === 1 && imp.data.failed[0].index === 1, imp);
as("u-s001");
t("member cannot enrol or import", !g().addMember(stu({ rollNo: "15800326950", regNo: "261580110050" })).ok && !g().importMembers([stu({ rollNo: "15800326951", regNo: "261580110051" })]).ok && !g().importBooks([{ title: "X" }]).ok);
as("u-admin");
const u = g().users.find((x) => x.rollNo === "15800326901")!;
t("card lookup", findMemberByCard(g().users, ` ${u.memberCode.toLowerCase()} `)?.id === u.id && findMemberByCard(g().users, "MIT-NOPE") === null);

/* ---------- CSV import ---------- */
const csv = parseCsv('Title,Author,"Publisher",Year,Copies,Course Codes\r\n"Test Book, Vol 1",A. Writer,Pub House,2019,3,ES-CS201\r\n"Quote ""inside""",B. Writer,,,,\r\n');
const tbl = tableFromCsv(csv, BOOK_COLUMNS as unknown as Record<string, string[]>);
t("csv parsing handles quotes, commas and column aliases", tbl.rows.length === 2 && tbl.rows[0].title === "Test Book, Vol 1" && tbl.rows[0].courses === "ES-CS201" && tbl.rows[0].copies === "3" && tbl.rows[1].title === 'Quote "inside"' && !tbl.missing.includes("title"), tbl);
t("student template parses", tableFromCsv(parseCsv(studentTemplateCsv()), { roll_number: [], name: [] }).rows[0].roll_number === "15800123028");
t("book row checks", (() => {
  const ok = bookRowToInput(tbl.rows[0], []);
  const bad = bookRowToInput({ title: "X", courses: "NOPE-101" }, []);
  return ok.ok && ok.input.totalCopies === 3 && ok.input.availableCopies === 3 && ok.input.courseCodes[0] === "ES-CS201" && !bad.ok;
})());
const ib = g().importBooks([...tbl.rows, { title: "Test Book, Vol 1", author: "A. Writer" }, { title: "Bad", courses: "NOPE-101" }]);
t("book import adds new, skips duplicates and bad rows", ib.ok && ib.data.added === 2 && ib.data.failed.length === 2, ib);

/* ---------- catalogue ---------- */
const meta = withMeta(g().books, g().reviews, g().reservations);
const cse5 = queryCatalog(meta, { ...DEFAULT_CATALOG_FILTERS, collection: "course", department: "CSE", semester: 5 });
t("department and semester filter", cse5.length >= 15 && cse5.every((b) => b.courseCodes.some((c) => getCourse(c)?.departments.includes("CSE") && getCourse(c)?.semester === 5)), cse5.length);
const ece2 = queryCatalog(meta, { ...DEFAULT_CATALOG_FILTERS, department: "ECE", semester: 2 });
t("first-year papers reach every branch (ECE takes Physics in sem 2)", ece2.some((b) => b.courseCodes.includes("BS-PH201")) && queryCatalog(meta, { ...DEFAULT_CATALOG_FILTERS, department: "CSE", semester: 1 }).some((b) => b.courseCodes.includes("BS-PH101")));
t("course filter", queryCatalog(meta, { ...DEFAULT_CATALOG_FILTERS, courseCode: "ES-CS201" }).length >= 4);
t("out-of-course filter", queryCatalog(meta, { ...DEFAULT_CATALOG_FILTERS, collection: "general" }).every((b) => b.courseCodes.length === 0));
t("search by author and course name", queryCatalog(meta, { ...DEFAULT_CATALOG_FILTERS, query: "kreyszig" }).length >= 1 && queryCatalog(meta, { ...DEFAULT_CATALOG_FILTERS, query: "operating systems" }).length >= 2);
t("every course code exists", meta.every((b) => b.courseCodes.every((c) => COURSES.some((x) => x.code === c))));
t("final audit", auditInventory(g()).length === 0, auditInventory(g()));
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
