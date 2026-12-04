/** Cross-checks the analytics engine against direct counts on the generated demo library. Run: npx tsx scripts/verify-analytics.ts */
import { generateDemo } from "@/data/seed";
import { buildReport, dayStart, parseDay, DAY, ymd } from "@/lib/analytics/compute";
import { reportToCsv } from "@/lib/analytics/export";
import { parseReg, parseRoll } from "@/lib/makaut";
import type { AnalyticsInput, AnalyticsFilters, Report } from "@/lib/analytics/types";

let fails = 0;
const t = (n: string, c: boolean, x?: unknown) => { if (!c) fails++; console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(x)); };
const now = new Date();
const { data, visits } = generateDemo(now);
const ms = (s: string | null) => (s ? new Date(s).getTime() : null);
const input: AnalyticsInput = {
  now: now.getTime(),
  users: data.users.filter((u) => u.role === "member").map((u) => {
    const roll = u.rollNo ? parseRoll(u.rollNo) : null; const reg = u.regNo ? parseReg(u.regNo) : null;
    return { id: u.id, name: u.name, tier: u.tier, dept: u.department ?? null, semester: u.semester ?? null, status: u.status as never, gender: u.gender, roll: u.rollNo, joinedAt: ms(u.joinedAt)!, leftAt: ms(u.leftAt), lateral: !!reg && typeof reg !== "string" && reg.lateral, adm: u.tier === "Student" && roll && typeof roll !== "string" ? roll.admissionYear : null };
  }),
  books: data.books.map((b) => ({ id: b.id, title: b.title, material: b.material, subject: b.subject, total: b.totalCopies, available: b.availableCopies, createdAt: ms(b.createdAt)!, lost: data.copies.filter((c) => c.bookId === b.id && c.status === "lost").length, damaged: data.copies.filter((c) => c.bookId === b.id && c.status === "damaged").length })),
  loans: data.loans.map((l) => ({ id: l.id, bookId: l.bookId, userId: l.userId, issued: ms(l.issuedAt)!, due: ms(l.dueAt)!, returned: ms(l.returnedAt), renewals: l.renewalCount })),
  fines: data.fines.map((f) => ({ id: f.id, userId: f.userId, amount: f.amount, original: f.originalAmount, days: f.daysOverdue, status: f.status, created: ms(f.createdAt)!, resolved: ms(f.resolvedAt) })),
  reservations: data.reservations.map((r) => ({ id: r.id, bookId: r.bookId, userId: r.userId, created: ms(r.createdAt)!, status: r.status, notified: ms(r.notifiedAt), resolved: ms(r.resolvedAt) })),
  wishlist: data.wishlist.map((w) => ({ userId: w.userId, bookId: w.bookId, added: ms(w.addedAt)! })),
  visits: visits.map((v) => ({ userId: v.userId, entered: ms(v.enteredAt)!, left: ms(v.leftAt) })),
  seats: 150,
};
const today = dayStart(now.getTime());
const F = (o: Partial<AnalyticsFilters> = {}): AnalyticsFilters => ({ from: ymd(today - 89 * DAY), to: ymd(today), dept: "all", year: "all", who: "all", ...o });
const kpiOf = (r: Report, sec: string, label: string) => r.sections.find((s) => s.id === sec)!.kpis.find((k) => k.label === label)!.value;
const num = (s: string) => Number(s.replace(/[₹,%\s]/g, "").replace(/,/g, ""));

const f = F();
const rep = buildReport(input, f);
const from = parseDay(f.from), to = parseDay(f.to) + DAY - 1;
const direct = input.loans.filter((l) => l.issued >= from && l.issued <= to).length;
t("sections present", rep.sections.map((s) => s.id).join() === "overview,circulation,collection,demand,members,fines,room,departments");
t("books issued equals direct count", num(kpiOf(rep, "overview", "Books issued")) === direct, [kpiOf(rep, "overview", "Books issued"), direct]);
t("returned equals direct count", num(kpiOf(rep, "overview", "Books returned")) === input.loans.filter((l) => l.returned !== null && l.returned >= from && l.returned <= to).length);
t("visits equals direct count", num(kpiOf(rep, "overview", "Reading-room visits")) === input.visits.filter((v) => v.entered >= from && v.entered <= to).length);
const chargedDirect = input.fines.filter((f2) => f2.created >= from && f2.created <= to).reduce((s, x) => s + x.original, 0);
t("fines charged equals direct sum", num(kpiOf(rep, "overview", "Late fines charged")) === Math.round(chargedDirect), [kpiOf(rep, "overview", "Late fines charged"), chargedDirect]);

const trend = rep.sections[0].blocks.find((b) => b.id === "loans-trend");
t("trend buckets add up to total issued", trend?.type === "chart" && trend.data.reduce((s, r) => s + Number(r.issued), 0) === direct);
const byKind = rep.sections[1].blocks.find((b) => b.id === "by-kind");
t("loans by kind adds up", byKind?.type === "chart" && byKind.data.reduce((s, r) => s + Number(r.loans), 0) === direct);
const bySub = rep.sections[1].blocks.find((b) => b.id === "by-subject");
t("loans by subject adds up", bySub?.type === "chart" && bySub.data.reduce((s, r) => s + Number(r.loans), 0) === direct);
const byBranch = rep.sections[1].blocks.find((b) => b.id === "by-branch");
t("loans by branch plus loans by members without a branch adds up", byBranch?.type === "chart" && byBranch.data.reduce((s, r) => s + Number(r.loans), 0) + input.loans.filter((l) => l.issued >= from && l.issued <= to && input.users.find((u) => u.id === l.userId)!.dept === null).length === direct);

// Filters
const cse = buildReport(input, F({ dept: "CSE" }));
const cseIds = new Set(input.users.filter((u) => u.dept === "CSE").map((u) => u.id));
t("branch filter counts only that branch's loans", num(kpiOf(cse, "overview", "Books issued")) === input.loans.filter((l) => l.issued >= from && l.issued <= to && cseIds.has(l.userId)).length);
const fac = buildReport(input, F({ who: "faculty" }));
t("faculty filter covers only faculty and staff", fac.population > 0 && fac.population <= input.users.filter((u) => u.tier !== "Student").length);
const yr = buildReport(input, F({ year: "3" }));
t("year filter narrows the population", yr.population > 0 && yr.population < rep.population, [yr.population, rep.population]);
const all = buildReport(input, F({ from: ymd(today - 1095 * DAY) }));
t("longer period gives monthly buckets", (all.sections[0].blocks.find((b) => b.id === "loans-trend") as { data: unknown[] }).data.length >= 30);
const one = buildReport(input, F({ from: ymd(today), to: ymd(today) }));
t("single day works", one.sections.length === 8);
const empty = buildReport(input, F({ from: ymd(today + 5 * DAY), to: ymd(today + 9 * DAY) }));
t("a period with no activity does not break", empty.sections.length === 8 && num(kpiOf(empty, "overview", "Books issued")) === 0);

// Occupancy never beyond seats; no NaN anywhere
const json = JSON.stringify(rep);
t("no NaN or Infinity in report", !/NaN|Infinity/.test(json));
const occ = rep.sections.find((s) => s.id === "room")!.blocks.find((b) => b.id === "occupancy");
t("occupancy stays within the 150 seats", occ?.type === "chart" && occ.data.every((r) => Number(r.people) <= 150), occ);
const csv = reportToCsv(rep);
t("CSV has every section", rep.sections.every((s) => csv.includes(s.title.toUpperCase())) && csv.includes("Books issued"));
t("CSV escapes commas", !csv.split("\r\n").some((l) => (l.match(/"/g)?.length ?? 0) % 2 === 1));
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
