/**
 * lib/analytics/compute.ts
 * Turns raw library rows into the analytics report. Pure: the same input always gives the same report,
 * and it is used by the API, the dashboard and the tests.
 */
import { currentSemester } from "@/lib/makaut";
import type {
  ABook, AFine, ALoan, AnalyticsFilters, AnalyticsInput, ARes, AUser, Block, ChartBlock, Format, Kpi, Report, Row, Section, TableBlock, TableColumn,
} from "@/lib/analytics/types";

export const DAY = 86_400_000;
const IST = 330 * 60_000; // the library keeps Indian Standard Time
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const BRANCHES = ["CSE", "ECE", "EE", "ME", "CE"] as const;
const BRANCH_NAME: Record<string, string> = { CSE: "Computer Science", ECE: "Electronics & Comm.", EE: "Electrical", ME: "Mechanical", CE: "Civil" };
const MATERIAL_LABEL: Record<string, string> = { text: "Text books", book_bank: "Book bank", reference: "Reference", question_paper: "Question papers", departmental: "Departmental library" };
const MATERIALS = ["text", "book_bank", "reference", "question_paper", "departmental"] as const;

/* ---------------- time helpers ---------------- */
export const dayStart = (ms: number) => Math.floor((ms + IST) / DAY) * DAY - IST;
const parts = (ms: number) => {
  const d = new Date(ms + IST);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay(), h: d.getUTCHours(), min: d.getUTCMinutes() };
};
export const parseDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d) - IST;
};
export const ymd = (ms: number) => {
  const p = parts(ms);
  return `${p.y}-${String(p.m + 1).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
};
const dayLabel = (ms: number) => {
  const p = parts(ms);
  return `${p.d} ${MONTHS[p.m]}`;
};
const longDay = (ms: number) => `${dayLabel(ms)} ${parts(ms).y}`;
const monthStart = (ms: number) => {
  const p = parts(ms);
  return Date.UTC(p.y, p.m, 1) - IST;
};

type Gran = "day" | "week" | "month";
interface Bucket { start: number; label: string }
function makeBuckets(from: number, to: number): { gran: Gran; buckets: Bucket[]; keyOf: (ms: number) => number } {
  const days = Math.round((to - from) / DAY) + 1;
  const gran: Gran = days <= 45 ? "day" : days <= 210 ? "week" : "month";
  const keyOf = (ms: number) => {
    if (gran === "day") return dayStart(ms);
    if (gran === "week") return dayStart(ms) - ((parts(ms).dow + 6) % 7) * DAY;
    return monthStart(ms);
  };
  const buckets: Bucket[] = [];
  let k = keyOf(from);
  while (k <= to) {
    const p = parts(k);
    buckets.push({ start: k, label: gran === "month" ? `${MONTHS[p.m]} ${String(p.y).slice(2)}` : dayLabel(k) });
    k = gran === "month" ? Date.UTC(p.y, p.m + 1, 1) - IST : k + (gran === "week" ? 7 : 1) * DAY;
  }
  return { gran, buckets, keyOf };
}

/* ---------------- formatting ---------------- */
const nf = new Intl.NumberFormat("en-IN");
export const fmtInt = (v: number) => nf.format(Math.round(v));
const fmtDec = (v: number, d = 1) => nf.format(Math.round(v * 10 ** d) / 10 ** d);
export const fmtMoney = (v: number) => `₹${nf.format(Math.round(v))}`;
const fmtPct = (v: number) => `${Math.round(v)}%`;
export function formatValue(v: unknown, f: Format | undefined): string {
  if (v === null || v === undefined || v === "") return "–";
  if (typeof v !== "number") return String(v);
  switch (f) {
    case "money": return fmtMoney(v);
    case "pct": return fmtPct(v);
    case "dec1": return fmtDec(v);
    case "int": return fmtInt(v);
    default: return Number.isInteger(v) ? fmtInt(v) : fmtDec(v);
  }
}
const pctOf = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);
const round1 = (v: number) => Math.round(v * 10) / 10;
function delta(cur: number, prev: number): number | null {
  if (prev <= 0) return null;
  return ((cur - prev) / prev) * 100;
}
const kpi = (label: string, value: string, extra: Partial<Kpi> = {}): Kpi => ({ label, value, ...extra });

const tally = <T,>(items: T[], key: (x: T) => string | number | null | undefined) => {
  const m = new Map<string | number, number>();
  for (const it of items) {
    const k = key(it);
    if (k === null || k === undefined) continue;
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
};
const topN = <T,>(items: T[], n: number, by: (x: T) => number) => [...items].sort((a, b) => by(b) - by(a)).slice(0, n);

function table(id: string, title: string, columns: TableColumn[], rows: Row[], extra: { description?: string; note?: string } = {}): TableBlock {
  return { type: "table", id, title, columns, rows, ...extra };
}
function chart(c: Omit<ChartBlock, "type">): ChartBlock {
  return { type: "chart", ...c };
}

/* ---------------- the engine ---------------- */
export function buildReport(input: AnalyticsInput, filters: AnalyticsFilters): Report {
  const from = parseDay(filters.from);
  const to = parseDay(filters.to) + DAY - 1;
  const span = to - from + 1;
  const prevFrom = from - span;
  const prevTo = from - 1;
  const { now } = input;

  const semAt = (u: AUser, t: number): number | null => {
    if (u.adm === null) return null;
    const at = Math.min(t, u.leftAt ?? t);
    const s = currentSemester(u.adm, u.lateral, new Date(at));
    return s === null ? (at > u.joinedAt ? 8 : null) : s;
  };
  const yearAt = (u: AUser, t: number) => {
    const s = semAt(u, t);
    return s === null ? null : Math.ceil(s / 2);
  };

  // Who the report covers
  const members = input.users.filter((u) => {
    if (filters.who === "students" && u.tier !== "Student") return false;
    if (filters.who === "faculty" && u.tier === "Student") return false;
    if (filters.dept !== "all" && u.dept !== filters.dept) return false;
    if (filters.year !== "all") {
      if (u.tier !== "Student") return false;
      if (yearAt(u, to) !== Number(filters.year)) return false;
    }
    return true;
  });
  const byId = new Map(input.users.map((u) => [u.id, u]));
  const pop = new Set(members.map((u) => u.id));
  const enrolled = (u: AUser, a: number, b: number) => u.joinedAt <= b && (u.leftAt === null || u.leftAt >= a);
  const enrolledNow = members.filter((u) => enrolled(u, from, to));
  const enrolledPrev = members.filter((u) => enrolled(u, prevFrom, prevTo));
  const bookById = new Map(input.books.map((b) => [b.id, b]));

  const inRange = (t: number, a = from, b = to) => t >= a && t <= b;
  const loansIn = (a: number, b: number) => input.loans.filter((l) => pop.has(l.userId) && inRange(l.issued, a, b));
  const returnsIn = (a: number, b: number) => input.loans.filter((l) => pop.has(l.userId) && l.returned !== null && inRange(l.returned, a, b));
  const L = loansIn(from, to);
  const Lp = loansIn(prevFrom, prevTo);
  const R = returnsIn(from, to);
  const Rp = returnsIn(prevFrom, prevTo);
  const V = input.visits.filter((v) => pop.has(v.userId) && inRange(v.entered));
  const Vp = input.visits.filter((v) => pop.has(v.userId) && inRange(v.entered, prevFrom, prevTo));
  const F = input.fines.filter((f) => pop.has(f.userId) && inRange(f.created));
  const Fp = input.fines.filter((f) => pop.has(f.userId) && inRange(f.created, prevFrom, prevTo));
  const RS = input.reservations.filter((r) => pop.has(r.userId) && inRange(r.created));
  const RSp = input.reservations.filter((r) => pop.has(r.userId) && inRange(r.created, prevFrom, prevTo));

  // Days the library was open (any activity at all), so averages are per open day
  const openDays = (a: number, b: number) => {
    const s = new Set<number>();
    for (const l of input.loans) if (inRange(l.issued, a, b)) s.add(dayStart(l.issued));
    for (const v of input.visits) if (inRange(v.entered, a, b)) s.add(dayStart(v.entered));
    return Math.max(1, s.size);
  };
  const open = openDays(from, to);
  const openPrev = openDays(prevFrom, prevTo);
  const { gran, buckets, keyOf } = makeBuckets(from, to);
  const granWord = gran === "day" ? "day" : gran === "week" ? "week" : "month";
  const perBucket = <T,>(items: T[], at: (x: T) => number) => {
    const counts = new Map<number, number>();
    for (const it of items) {
      const k = keyOf(at(it));
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return counts;
  };

  const bk = (l: ALoan) => bookById.get(l.bookId);
  const late = (l: ALoan) => l.returned !== null && dayStart(l.returned) > dayStart(l.due);
  const daysLate = (l: ALoan) => (l.returned === null ? 0 : Math.max(0, Math.round((dayStart(l.returned) - dayStart(l.due)) / DAY)));
  const kept = (l: ALoan) => (l.returned === null ? null : Math.max(0, Math.round((dayStart(l.returned) - dayStart(l.issued)) / DAY)));

  const rangeLabel = `${longDay(from)} to ${longDay(to)}`;
  const previousLabel = `${longDay(prevFrom)} to ${longDay(prevTo)}`;
  const studentsOnly = enrolledNow.filter((u) => u.tier === "Student");
  const borrowers = new Set(L.map((l) => l.userId));
  const borrowersPrev = new Set(Lp.map((l) => l.userId));
  const visitors = new Set(V.map((v) => v.userId));
  const lateReturns = R.filter(late);
  const lateReturnsPrev = Rp.filter(late);
  const finesCharged = F.reduce((s, f) => s + f.original, 0);
  const finesChargedPrev = Fp.reduce((s, f) => s + f.original, 0);
  const sections: Section[] = [];

  /* =============== Overview =============== */
  {
    const issuedBy = perBucket(L, (l) => l.issued);
    const returnedBy = perBucket(R, (l) => l.returned!);
    const visitsBy = perBucket(V, (v) => v.entered);
    const insights: string[] = [];
    const dow = tally(L, (l) => parts(l.issued).dow);
    if (L.length) {
      const [d, n] = [...dow.entries()].sort((a, b) => b[1] - a[1])[0];
      insights.push(`${WEEKDAYS[d as number]} is the busiest day for borrowing, with about ${fmtDec(n / Math.max(1, Math.round(span / DAY / 7)))} books issued on a typical one.`);
      const hr = [...tally(L, (l) => parts(l.issued).h).entries()].sort((a, b) => b[1] - a[1])[0];
      insights.push(`Most books go out around ${hr[0]}:00 to ${Number(hr[0]) + 1}:00.`);
      const subj = [...tally(L, (l) => bk(l)?.subject).entries()].sort((a, b) => b[1] - a[1])[0];
      if (subj) insights.push(`${subj[0]} is the most borrowed subject (${fmtPct(pctOf(subj[1], L.length))} of loans).`);
      const top = [...tally(L, (l) => l.bookId).entries()].sort((a, b) => b[1] - a[1])[0];
      if (top) insights.push(`The most borrowed title is "${bookById.get(String(top[0]))?.title}" (${top[1]} loans).`);
    }
    if (R.length) insights.push(`${fmtPct(pctOf(R.length - lateReturns.length, R.length))} of returned books came back on time.`);
    const waiting = RS.filter((r) => r.status === "fulfilled").length;
    if (RS.length) insights.push(`${RS.length} waiting-list requests were made; ${waiting} ended with the student collecting the book.`);
    if (V.length) {
      const hv = [...tally(V, (v) => parts(v.entered).h).entries()].sort((a, b) => b[1] - a[1])[0];
      insights.push(`The reading room is busiest around ${hv[0]}:00 and averages ${fmtInt(V.length / open)} visits on each open day.`);
    }
    sections.push({
      id: "overview",
      title: "Overview",
      summary: "The main numbers for the period, compared with the period just before it.",
      kpis: [
        kpi("Books issued", fmtInt(L.length), { delta: delta(L.length, Lp.length), good: "up", hint: `${fmtDec(L.length / open)} per open day` }),
        kpi("Books returned", fmtInt(R.length), { delta: delta(R.length, Rp.length), good: "none" }),
        kpi("Active borrowers", fmtInt(borrowers.size), { delta: delta(borrowers.size, borrowersPrev.size), good: "up", hint: `${fmtPct(pctOf(borrowers.size, enrolledNow.length))} of members` }),
        kpi("Reading-room visits", fmtInt(V.length), { delta: delta(V.length, Vp.length), good: "up", hint: `${fmtInt(visitors.size)} different people` }),
        kpi("On-time returns", R.length ? fmtPct(pctOf(R.length - lateReturns.length, R.length)) : "–", { delta: R.length && Rp.length ? pctOf(R.length - lateReturns.length, R.length) - pctOf(Rp.length - lateReturnsPrev.length, Rp.length) : null, good: "up", hint: "change in percentage points" }),
        kpi("Late fines charged", fmtMoney(finesCharged), { delta: delta(finesCharged, finesChargedPrev), good: "down" }),
        kpi("Waiting-list requests", fmtInt(RS.length), { delta: delta(RS.length, RSp.length), good: "none", hint: "students who wanted a book that was out" }),
        kpi("Members covered", fmtInt(enrolledNow.length), { hint: filters.who === "all" ? `${fmtInt(studentsOnly.length)} students` : undefined }),
      ],
      blocks: [
        { type: "insights", id: "insights", title: "What stands out", items: insights },
        chart({ id: "loans-trend", title: `Books issued and returned, by ${granWord}`, kind: "bar", xKey: "label", series: [{ key: "issued", label: "Issued" }, { key: "returned", label: "Returned" }], format: "int",
          data: buckets.map((b) => ({ label: b.label, issued: issuedBy.get(b.start) ?? 0, returned: returnedBy.get(b.start) ?? 0 })) }),
        chart({ id: "visits-trend", title: `Reading-room visits, by ${granWord}`, kind: "line", xKey: "label", series: [{ key: "visits", label: "Visits" }], format: "int",
          data: buckets.map((b) => ({ label: b.label, visits: visitsBy.get(b.start) ?? 0 })) }),
      ],
    });
  }

  /* =============== Circulation =============== */
  {
    const issuedBy = perBucket(L, (l) => l.issued);
    const renewed = L.filter((l) => l.renewals > 0).length;
    const keptList = R.map(kept).filter((x): x is number => x !== null);
    const hours = [10, 11, 12, 13, 14, 15, 16];
    const hourCount = tally(L, (l) => parts(l.issued).h);
    const dowCount = tally(L, (l) => parts(l.issued).dow);
    const dowDays = new Map<number, Set<number>>();
    const addDow = (t: number) => {
      const p = parts(t).dow;
      (dowDays.get(p) ?? dowDays.set(p, new Set()).get(p)!).add(dayStart(t));
    };
    for (const l of input.loans) if (inRange(l.issued)) addDow(l.issued);
    for (const v of input.visits) if (inRange(v.entered)) addDow(v.entered);
    const buckets2: [string, (d: number) => boolean][] = [["Same day", (d) => d === 0], ["1 day", (d) => d === 1], ["2–5 days", (d) => d >= 2 && d <= 5], ["6–10 days", (d) => d >= 6 && d <= 10], ["11–15 days", (d) => d >= 11 && d <= 15], ["16–30 days", (d) => d >= 16 && d <= 30], ["31–90 days", (d) => d >= 31 && d <= 90], ["Over 90 days", (d) => d > 90]];
    const bySubject = [...tally(L, (l) => bk(l)?.subject).entries()].sort((a, b) => b[1] - a[1]);
    const overdueNow = input.loans.filter((l) => pop.has(l.userId) && l.returned === null && l.due < now).length;
    const onLoanNow = input.loans.filter((l) => pop.has(l.userId) && l.returned === null).length;
    const kindRows: Row[] = MATERIALS.map((m) => {
      const ls = L.filter((l) => bk(l)?.material === m);
      const rs = R.filter((l) => bk(l)?.material === m);
      const lt = rs.filter(late);
      return { kind: MATERIAL_LABEL[m], loans: ls.length, share: pctOf(ls.length, L.length), returned: rs.length, late: lt.length, lateRate: pctOf(lt.length, rs.length), avgLate: lt.length ? lt.reduce((s, l) => s + daysLate(l), 0) / lt.length : 0, renewals: ls.reduce((s, l) => s + l.renewals, 0) };
    });
    const branchLoans = BRANCHES.map((b) => ({ branch: b, loans: L.filter((l) => byId.get(l.userId)?.dept === b).length }));
    const yearLoans = [1, 2, 3, 4].map((y) => ({ year: `Year ${y}`, loans: L.filter((l) => { const u = byId.get(l.userId); return u?.tier === "Student" && yearAt(u, l.issued) === y; }).length }));
    sections.push({
      id: "circulation",
      title: "Circulation",
      summary: "How many books go out and come back, when, to whom, and how long they are kept.",
      kpis: [
        kpi("Books issued", fmtInt(L.length), { delta: delta(L.length, Lp.length), good: "up" }),
        kpi("Per open day", fmtDec(L.length / open), { delta: delta(L.length / open, Lp.length / openPrev), good: "up", hint: `${open} open days` }),
        kpi("Average time kept", keptList.length ? `${fmtDec(keptList.reduce((s, x) => s + x, 0) / keptList.length)} days` : "–"),
        kpi("Renewed", L.length ? fmtPct(pctOf(renewed, L.length)) : "–", { hint: `${fmtInt(renewed)} loans renewed` }),
        kpi("Returned late", R.length ? fmtPct(pctOf(lateReturns.length, R.length)) : "–", { good: "down", delta: R.length && Rp.length ? pctOf(lateReturns.length, R.length) - pctOf(lateReturnsPrev.length, Rp.length) : null, hint: "change in percentage points" }),
        kpi("On loan now", fmtInt(onLoanNow), { hint: `${fmtInt(overdueNow)} overdue today` }),
      ],
      blocks: [
        chart({ id: "issued-trend", title: `Books issued, by ${granWord}`, kind: "line", xKey: "label", series: [{ key: "issued", label: "Issued" }], format: "int", data: buckets.map((b) => ({ label: b.label, issued: issuedBy.get(b.start) ?? 0 })) }),
        chart({ id: "by-weekday", title: "Busiest days of the week", description: "Average books issued on each weekday.", kind: "bar", xKey: "day", series: [{ key: "avg", label: "Books per day" }], format: "dec1",
          data: [1, 2, 3, 4, 5, 6].map((d) => ({ day: WEEKDAYS[d], avg: round1(ratio(dowCount.get(d) ?? 0, dowDays.get(d)?.size ?? 0)) })) }),
        chart({ id: "by-hour", title: "Busiest hours", description: "Books issued in each hour of the day (library hours 10:00 to 17:00).", kind: "bar", xKey: "hour", series: [{ key: "loans", label: "Books issued" }], format: "int",
          data: hours.map((h) => ({ hour: `${h}:00`, loans: hourCount.get(h) ?? 0 })) }),
        chart({ id: "by-kind", title: "Loans by kind of item", kind: "donut", xKey: "kind", series: [{ key: "loans", label: "Loans" }], format: "int", data: kindRows.filter((r) => (r.loans as number) > 0).map((r) => ({ kind: r.kind, loans: r.loans })) }),
        chart({ id: "by-subject", title: "Loans by subject", kind: "hbar", xKey: "subject", series: [{ key: "loans", label: "Loans" }], format: "int", data: bySubject.map(([s, n]) => ({ subject: String(s), loans: n })) }),
        chart({ id: "by-branch", title: "Loans by the borrower's branch", kind: "bar", xKey: "branch", series: [{ key: "loans", label: "Loans" }], format: "int", data: branchLoans }),
        chart({ id: "by-year", title: "Loans by year of study", description: "Year of study when the book was borrowed. Students only.", kind: "bar", xKey: "year", series: [{ key: "loans", label: "Loans" }], format: "int", data: yearLoans }),
        chart({ id: "kept-days", title: "How long books are kept", description: "Returned books, by days between issue and return.", kind: "bar", xKey: "span", series: [{ key: "n", label: "Returned books" }], format: "int",
          data: buckets2.map(([label, test]) => ({ span: label, n: keptList.filter(test).length })) }),
        table("kind-table", "Returns by kind of item", [
          { key: "kind", label: "Kind" }, { key: "loans", label: "Issued", format: "int", align: "right" }, { key: "share", label: "Share of loans", format: "pct", align: "right" },
          { key: "returned", label: "Returned", format: "int", align: "right" }, { key: "late", label: "Late", format: "int", align: "right" }, { key: "lateRate", label: "Late rate", format: "pct", align: "right" },
          { key: "avgLate", label: "Avg days late", format: "dec1", align: "right" }, { key: "renewals", label: "Renewals", format: "int", align: "right" },
        ], kindRows),
      ],
    });
  }

  /* =============== Collection =============== */
  {
    const loansByBook = tally(L, (l) => l.bookId);
    const readersByBook = new Map<string, Set<string>>();
    for (const l of L) (readersByBook.get(l.bookId) ?? readersByBook.set(l.bookId, new Set()).get(l.bookId)!).add(l.userId);
    const lendable = input.books.filter((b) => b.material !== "departmental");
    const unused = lendable.filter((b) => !loansByBook.has(b.id) && b.material !== "question_paper");
    const copiesTotal = input.books.reduce((s, b) => s + b.total, 0);
    const available = input.books.reduce((s, b) => s + b.available, 0);
    const lost = input.books.reduce((s, b) => s + b.lost, 0);
    const damaged = input.books.reduce((s, b) => s + b.damaged, 0);
    const onLoan = input.loans.filter((l) => l.returned === null).length;
    const group = (key: (b: ABook) => string, order?: string[]) => {
      const m = new Map<string, ABook[]>();
      for (const b of input.books) (m.get(key(b)) ?? m.set(key(b), []).get(key(b))!).push(b);
      const names = order ?? [...m.keys()].sort();
      return names.filter((k) => m.has(k)).map((k) => {
        const bs = m.get(k)!;
        const ids = new Set(bs.map((b) => b.id));
        const loans = L.filter((l) => ids.has(l.bookId)).length;
        const copies = bs.reduce((s, b) => s + b.total, 0);
        return {
          name: k, titles: bs.length, copies, loans, perCopy: ratio(loans, copies), unused: bs.filter((b) => b.material !== "departmental" && b.material !== "question_paper" && !loansByBook.has(b.id)).length,
          lost: bs.reduce((s, b) => s + b.lost, 0), damaged: bs.reduce((s, b) => s + b.damaged, 0), onShelf: bs.reduce((s, b) => s + b.available, 0),
        };
      });
    };
    const kindRows = group((b) => MATERIAL_LABEL[b.material], MATERIALS.map((m) => MATERIAL_LABEL[m]));
    const subjectRows = group((b) => b.subject).sort((a, b) => b.loans - a.loans);
    const cols = (first: string): TableColumn[] => [
      { key: "name", label: first }, { key: "titles", label: "Titles", format: "int", align: "right" }, { key: "copies", label: "Copies", format: "int", align: "right" },
      { key: "loans", label: "Loans", format: "int", align: "right" }, { key: "perCopy", label: "Loans per copy", format: "dec1", align: "right" }, { key: "unused", label: "Never borrowed", format: "int", align: "right" },
      { key: "lost", label: "Lost", format: "int", align: "right" }, { key: "damaged", label: "Damaged", format: "int", align: "right" },
    ];
    const addedByYear = tally(input.books, (b) => parts(b.createdAt).y);
    const topTitles = topN([...loansByBook.entries()], 15, (e) => e[1]).map(([id, n]) => {
      const b = bookById.get(String(id))!;
      return { title: b.title, kind: MATERIAL_LABEL[b.material], subject: b.subject, copies: b.total, loans: n, readers: readersByBook.get(b.id)?.size ?? 0, perCopy: ratio(n, b.total) };
    });
    const idle = topN(unused, 15, (b) => b.total).map((b) => ({ title: b.title, kind: MATERIAL_LABEL[b.material], subject: b.subject, copies: b.total }));
    sections.push({
      id: "collection",
      title: "Collection",
      summary: "What the library owns, what gets used, and what sits on the shelf. Loans are counted for the chosen period and members.",
      kpis: [
        kpi("Titles", fmtInt(input.books.length), { hint: `${fmtInt(copiesTotal)} copies` }),
        kpi("On the shelf now", fmtInt(available), { hint: `${fmtInt(onLoan)} on loan` }),
        kpi("Loans per copy", fmtDec(ratio(L.length, copiesTotal - input.books.filter((b) => b.material === "departmental").reduce((s, b) => s + b.total, 0)), 2), { hint: "in this period, lendable copies" }),
        kpi("Never borrowed", fmtInt(unused.length), { hint: `of ${fmtInt(lendable.length)} lendable titles in this period` }),
        kpi("Lost copies", fmtInt(lost), { good: "down" }),
        kpi("Damaged copies", fmtInt(damaged), { good: "down" }),
      ],
      blocks: [
        chart({ id: "subject-loans", title: "Loans by subject", kind: "hbar", xKey: "name", series: [{ key: "loans", label: "Loans" }], format: "int", data: subjectRows.map((r) => ({ name: r.name, loans: r.loans })) }),
        chart({ id: "subject-turnover", title: "Loans per copy, by subject", description: "A high number means copies are in constant use and the subject may need more of them.", kind: "hbar", xKey: "name", series: [{ key: "perCopy", label: "Loans per copy" }], format: "dec1",
          data: [...subjectRows].sort((a, b) => b.perCopy - a.perCopy).map((r) => ({ name: r.name, perCopy: round1(r.perCopy) })) }),
        chart({ id: "added-by-year", title: "Titles by the year they were added", kind: "bar", xKey: "year", series: [{ key: "titles", label: "Titles added" }], format: "int",
          data: [...addedByYear.entries()].sort((a, b) => Number(a[0]) - Number(b[0])).map(([y, n]) => ({ year: String(y), titles: n })) }),
        table("kind-usage", "Use by kind of item", cols("Kind"), kindRows),
        table("subject-usage", "Use by subject", cols("Subject"), subjectRows),
        table("top-titles", "Most borrowed titles", [
          { key: "title", label: "Title" }, { key: "kind", label: "Kind" }, { key: "subject", label: "Subject" }, { key: "copies", label: "Copies", format: "int", align: "right" },
          { key: "loans", label: "Loans", format: "int", align: "right" }, { key: "readers", label: "Readers", format: "int", align: "right" }, { key: "perCopy", label: "Loans per copy", format: "dec1", align: "right" },
        ], topTitles),
        table("idle-titles", "Titles nobody borrowed", [
          { key: "title", label: "Title" }, { key: "kind", label: "Kind" }, { key: "subject", label: "Subject" }, { key: "copies", label: "Copies on the shelf", format: "int", align: "right" },
        ], idle, { note: "Shows the 15 with the most copies. Titles that take up the most shelf space for the least use." }),
      ],
    });
  }

  /* =============== Demand and shortage =============== */
  {
    const wishAll = input.wishlist.filter((w) => pop.has(w.userId));
    const wishByBook = tally(wishAll, (w) => w.bookId);
    const reqByBook = tally(RS, (r) => r.bookId);
    const fulfilled = RS.filter((r) => r.status === "fulfilled" && r.resolved !== null);
    const waitDays = fulfilled.map((r) => Math.max(0, (r.resolved! - r.created) / DAY));
    const within7 = waitDays.filter((d) => d <= 7).length;
    const waitingNow = input.reservations.filter((r) => pop.has(r.userId) && r.status === "waiting");
    const outNow = input.books.filter((b) => b.material !== "departmental" && b.total > 0 && b.available === 0);
    const avgWaitByBook = new Map<string, number[]>();
    for (const r of fulfilled) (avgWaitByBook.get(r.bookId) ?? avgWaitByBook.set(r.bookId, []).get(r.bookId)!).push((r.resolved! - r.created) / DAY);
    const demandIds = new Set<string>([...reqByBook.keys(), ...wishByBook.keys()].map(String));
    const demandRows = [...demandIds].map((id) => {
      const b = bookById.get(id)!;
      const req = reqByBook.get(id) ?? 0;
      const wish = wishByBook.get(id) ?? 0;
      const unmet = req + wish;
      const waits = avgWaitByBook.get(id) ?? [];
      return { title: b.title, kind: MATERIAL_LABEL[b.material], subject: b.subject, copies: b.total, onShelf: b.available, requests: req, wishlists: wish, avgWait: waits.length ? waits.reduce((s, x) => s + x, 0) / waits.length : null, unmet, extra: Math.min(6, Math.ceil(unmet / 4)) };
    });
    const bySubj = new Map<string, number>();
    for (const r of demandRows) bySubj.set(String(r.subject), (bySubj.get(String(r.subject)) ?? 0) + (r.unmet as number));
    const status = tally(RS, (r) => r.status);
    const resBy = perBucket(RS, (r) => r.created);
    const statusLabel: Record<string, string> = { fulfilled: "Collected", expired: "Not collected in time", cancelled: "Cancelled", waiting: "Still waiting", ready: "Ready for pickup" };
    sections.push({
      id: "demand",
      title: "Demand and shortage",
      summary: "Where students want books the library cannot give them at that moment. Use it to decide what to buy.",
      kpis: [
        kpi("Waiting-list requests", fmtInt(RS.length), { delta: delta(RS.length, RSp.length), good: "none" }),
        kpi("Collected within a week", fulfilled.length ? fmtPct(pctOf(within7, fulfilled.length)) : "–", { hint: `${fmtInt(fulfilled.length)} requests collected` }),
        kpi("Average wait", waitDays.length ? `${fmtDec(waitDays.reduce((s, x) => s + x, 0) / waitDays.length)} days` : "–", { good: "down" }),
        kpi("Waiting right now", fmtInt(waitingNow.length)),
        kpi("Wishlist entries", fmtInt(wishAll.length), { hint: `${fmtInt(new Set(wishAll.map((w) => w.userId)).size)} members` }),
        kpi("Titles with no copy on the shelf", fmtInt(outNow.length), { good: "down" }),
      ],
      blocks: [
        chart({ id: "request-outcomes", title: "What happened to waiting-list requests", kind: "donut", xKey: "status", series: [{ key: "n", label: "Requests" }], format: "int", data: [...status.entries()].map(([k, n]) => ({ status: statusLabel[String(k)] ?? String(k), n })) }),
        chart({ id: "requests-trend", title: `Waiting-list requests, by ${granWord}`, kind: "line", xKey: "label", series: [{ key: "n", label: "Requests" }], format: "int", data: buckets.map((b) => ({ label: b.label, n: resBy.get(b.start) ?? 0 })) }),
        chart({ id: "unmet-subject", title: "Unmet demand by subject", description: "Waiting-list requests in the period plus current wishlist entries.", kind: "hbar", xKey: "subject", series: [{ key: "n", label: "Requests and wishlists" }], format: "int",
          data: [...bySubj.entries()].sort((a, b) => b[1] - a[1]).map(([s, n]) => ({ subject: s, n })) }),
        table("wanted", "Titles students wait for", [
          { key: "title", label: "Title" }, { key: "subject", label: "Subject" }, { key: "copies", label: "Copies", format: "int", align: "right" }, { key: "onShelf", label: "On shelf", format: "int", align: "right" },
          { key: "requests", label: "Requests", format: "int", align: "right" }, { key: "avgWait", label: "Avg wait (days)", format: "dec1", align: "right" }, { key: "wishlists", label: "Wishlists", format: "int", align: "right" },
        ], topN(demandRows, 20, (r) => (r.requests as number) * 10 + (r.wishlists as number)), { note: "The 20 titles with the most requests." }),
        table("purchase", "Suggested purchases", [
          { key: "title", label: "Title" }, { key: "kind", label: "Kind" }, { key: "copies", label: "Copies now", format: "int", align: "right" }, { key: "unmet", label: "Unmet demand", format: "int", align: "right" }, { key: "extra", label: "Suggested extra copies", format: "int", align: "right" },
        ], topN(demandRows.filter((r) => (r.extra as number) > 0), 20, (r) => (r.unmet as number)), { note: "Rule used: one extra copy for every 4 unmet requests (waiting-list requests plus wishlist entries), up to 6 copies per title." }),
      ],
    });
  }

  /* =============== Members =============== */
  {
    const borrowedBy = tally(L, (l) => l.userId);
    const visitsBy = tally(V, (v) => v.userId);
    const students = enrolledNow.filter((u) => u.tier === "Student");
    const stat = (list: AUser[]) => {
      const b = list.filter((u) => borrowedBy.has(u.id)).length;
      const loans = list.reduce((s, u) => s + (borrowedBy.get(u.id) ?? 0), 0);
      return { students: list.length, borrowers: b, share: pctOf(b, list.length), loans, perStudent: ratio(loans, list.length), neverBorrowed: list.length - b };
    };
    const branchRows = BRANCHES.map((b) => ({ name: b, ...stat(students.filter((u) => u.dept === b)) }));
    const yearRows = [1, 2, 3, 4].map((y) => ({ name: `Year ${y}`, ...stat(students.filter((u) => yearAt(u, to) === y)) }));
    const entryRows = [{ name: "Regular entry", ...stat(students.filter((u) => !u.lateral)) }, { name: "Lateral entry", ...stat(students.filter((u) => u.lateral)) }];
    const genderRows = [{ name: "Male", ...stat(students.filter((u) => u.gender === "male")) }, { name: "Female", ...stat(students.filter((u) => u.gender === "female")) }];
    const cols: TableColumn[] = [
      { key: "name", label: "Group" }, { key: "students", label: "Members", format: "int", align: "right" }, { key: "borrowers", label: "Borrowed at least once", format: "int", align: "right" }, { key: "share", label: "Share", format: "pct", align: "right" },
      { key: "loans", label: "Loans", format: "int", align: "right" }, { key: "perStudent", label: "Loans per member", format: "dec1", align: "right" },
    ];
    const levels: [string, (n: number) => boolean][] = [["None", (n) => n === 0], ["1–2", (n) => n >= 1 && n <= 2], ["3–5", (n) => n >= 3 && n <= 5], ["6–10", (n) => n >= 6 && n <= 10], ["11–20", (n) => n >= 11 && n <= 20], ["Over 20", (n) => n > 20]];
    const readers = topN(enrolledNow.filter((u) => borrowedBy.has(u.id)), 15, (u) => borrowedBy.get(u.id)!).map((u) => ({ name: u.name, roll: u.roll || "Faculty", branch: u.dept ?? "", loans: borrowedBy.get(u.id)!, visits: visitsBy.get(u.id) ?? 0 }));
    const cur = input.users.filter((u) => pop.has(u.id));
    const statusCount = tally(cur, (u) => u.status);
    const joined = members.filter((u) => inRange(u.joinedAt)).length;
    const leftIn = members.filter((u) => u.leftAt !== null && inRange(u.leftAt)).length;
    const pyramid = BRANCHES.map((b) => {
      const row: Row = { branch: b };
      for (const y of [1, 2, 3, 4]) row[`y${y}`] = cur.filter((u) => u.tier === "Student" && u.dept === b && (u.status === "active" || u.status === "suspended") && yearAt(u, now) === y).length;
      return row;
    });
    sections.push({
      id: "members",
      title: "Members",
      summary: "Who uses the library: by branch, year of study, entry type and how often. Counts cover students who were enrolled during the period.",
      kpis: [
        kpi("Members covered", fmtInt(enrolledNow.length), { delta: delta(enrolledNow.length, enrolledPrev.length), good: "none", hint: `${fmtInt(students.length)} students` }),
        kpi("Borrowed at least once", fmtPct(pctOf(borrowers.size, enrolledNow.length)), { hint: `${fmtInt(borrowers.size)} members` }),
        kpi("Loans per borrower", fmtDec(ratio(L.length, borrowers.size)), { delta: delta(ratio(L.length, borrowers.size), ratio(Lp.length, borrowersPrev.size)), good: "up" }),
        kpi("Never borrowed", fmtInt(enrolledNow.length - borrowers.size), { hint: "enrolled but no loans in the period" }),
        kpi("Joined in the period", fmtInt(joined)),
        kpi("Left or graduated", fmtInt(leftIn)),
      ],
      blocks: [
        chart({ id: "share-branch", title: "Share of students who borrowed, by branch", kind: "bar", xKey: "name", series: [{ key: "share", label: "Borrowed at least once (%)" }], format: "pct", data: branchRows.map((r) => ({ name: r.name, share: Math.round(r.share) })) }),
        chart({ id: "share-year", title: "Share of students who borrowed, by year", kind: "bar", xKey: "name", series: [{ key: "share", label: "Borrowed at least once (%)" }], format: "pct", data: yearRows.map((r) => ({ name: r.name, share: Math.round(r.share) })) }),
        chart({ id: "activity-levels", title: "How active are members?", description: "Members grouped by the number of books they borrowed in the period.", kind: "bar", xKey: "level", series: [{ key: "n", label: "Members" }], format: "int",
          data: levels.map(([level, test]) => ({ level, n: enrolledNow.filter((u) => test(borrowedBy.get(u.id) ?? 0)).length })) }),
        chart({ id: "pyramid", title: "Students today, by branch and year", description: "Current students only, regardless of the period.", kind: "stacked", xKey: "branch", series: [1, 2, 3, 4].map((y) => ({ key: `y${y}`, label: `Year ${y}` })), format: "int", data: pyramid }),
        table("by-branch", "By branch", cols, branchRows),
        table("by-year", "By year of study", cols, yearRows, { note: "Year of study at the end of the period." }),
        table("by-entry", "By entry type", cols, entryRows),
        table("by-gender", "By gender", cols, genderRows),
        table("statuses", "Membership status", [{ key: "status", label: "Status" }, { key: "n", label: "Members", format: "int", align: "right" }],
          [["active", "Active"], ["suspended", "Suspended"], ["alumni", "Alumni"], ["left", "Left before finishing"]].map(([k, label]) => ({ status: label, n: statusCount.get(k) ?? 0 }))),
        table("top-readers", "Most active readers", [
          { key: "name", label: "Name" }, { key: "roll", label: "Roll number" }, { key: "branch", label: "Branch" }, { key: "loans", label: "Loans", format: "int", align: "right" }, { key: "visits", label: "Visits", format: "int", align: "right" },
        ], readers),
      ],
    });
  }

  /* =============== Fines =============== */
  {
    const collected = input.fines.filter((f) => pop.has(f.userId) && f.status === "paid" && f.resolved !== null && inRange(f.resolved));
    const collectedPrev = input.fines.filter((f) => pop.has(f.userId) && f.status === "paid" && f.resolved !== null && inRange(f.resolved, prevFrom, prevTo));
    const waived = F.filter((f) => f.status === "waived");
    const owedNow = input.fines.filter((f) => pop.has(f.userId) && f.status === "pending");
    const sum = (fs: AFine[], k: "amount" | "original" = "amount") => fs.reduce((s, f) => s + f[k], 0);
    const chargedBy = new Map<number, number>();
    for (const f of F) chargedBy.set(keyOf(f.created), (chargedBy.get(keyOf(f.created)) ?? 0) + f.original);
    const collectedBy = new Map<number, number>();
    for (const f of collected) collectedBy.set(keyOf(f.resolved!), (collectedBy.get(keyOf(f.resolved!)) ?? 0) + f.amount);
    const ranges: [string, (d: number) => boolean][] = [["1–3 days", (d) => d >= 1 && d <= 3], ["4–7 days", (d) => d >= 4 && d <= 7], ["8–14 days", (d) => d >= 8 && d <= 14], ["15–30 days", (d) => d >= 15 && d <= 30], ["Over 30 days", (d) => d > 30]];
    const branchRows = BRANCHES.map((b) => {
      const ids = new Set(enrolledNow.filter((u) => u.dept === b).map((u) => u.id));
      const fs = F.filter((f) => ids.has(f.userId));
      const rs = R.filter((l) => ids.has(l.userId));
      const lates = rs.filter(late);
      return { branch: b, late: lates.length, lateRate: pctOf(lates.length, rs.length), charged: sum(fs, "original"), collected: sum(collected.filter((f) => ids.has(f.userId))), owed: sum(owedNow.filter((f) => ids.has(f.userId))), perStudent: ratio(sum(fs, "original"), ids.size) };
    });
    const debtors = new Map<string, number>();
    for (const f of owedNow) debtors.set(f.userId, (debtors.get(f.userId) ?? 0) + f.amount);
    const blocked = enrolledNow.filter((u) => u.status === "suspended").length;
    sections.push({
      id: "fines",
      title: "Late returns and fines",
      summary: "What was charged for late books, what has been collected, and who still owes.",
      kpis: [
        kpi("Charged", fmtMoney(finesCharged), { delta: delta(finesCharged, finesChargedPrev), good: "down" }),
        kpi("Collected", fmtMoney(sum(collected)), { delta: delta(sum(collected), sum(collectedPrev)), good: "up" }),
        kpi("Waived", fmtMoney(sum(waived, "original")), { hint: `${waived.length} fines` }),
        kpi("Still owed", fmtMoney(sum(owedNow)), { good: "down", hint: `${owedNow.length} unpaid fines` }),
        kpi("Late returns", R.length ? fmtPct(pctOf(lateReturns.length, R.length)) : "–", { good: "down" }),
        kpi("Average days late", lateReturns.length ? fmtDec(lateReturns.reduce((s, l) => s + daysLate(l), 0) / lateReturns.length) : "–", { good: "down" }),
        kpi("Blocked members", fmtInt(blocked), { hint: "unpaid fines over the limit" }),
      ],
      blocks: [
        chart({ id: "fines-trend", title: `Fines charged and collected, by ${granWord}`, kind: "bar", xKey: "label", series: [{ key: "charged", label: "Charged" }, { key: "collected", label: "Collected" }], format: "money",
          data: buckets.map((b) => ({ label: b.label, charged: Math.round(chargedBy.get(b.start) ?? 0), collected: Math.round(collectedBy.get(b.start) ?? 0) })) }),
        chart({ id: "days-late", title: "How late are returns?", kind: "bar", xKey: "range", series: [{ key: "n", label: "Late returns" }], format: "int", data: ranges.map(([range, test]) => ({ range, n: lateReturns.filter((l) => test(daysLate(l))).length })) }),
        chart({ id: "late-branch", title: "Late-return rate by branch", kind: "bar", xKey: "branch", series: [{ key: "lateRate", label: "Late returns (%)" }], format: "pct", data: branchRows.map((r) => ({ branch: r.branch, lateRate: Math.round(r.lateRate) })) }),
        table("fines-branch", "By branch", [
          { key: "branch", label: "Branch" }, { key: "late", label: "Late returns", format: "int", align: "right" }, { key: "lateRate", label: "Late rate", format: "pct", align: "right" },
          { key: "charged", label: "Charged", format: "money", align: "right" }, { key: "collected", label: "Collected", format: "money", align: "right" }, { key: "owed", label: "Still owed", format: "money", align: "right" }, { key: "perStudent", label: "Charged per member", format: "money", align: "right" },
        ], branchRows),
        table("debtors", "Members who owe the most", [
          { key: "name", label: "Name" }, { key: "roll", label: "Roll number" }, { key: "branch", label: "Branch" }, { key: "owed", label: "Owes", format: "money", align: "right" },
        ], topN([...debtors.entries()], 10, (e) => e[1]).map(([id, owed]) => { const u = byId.get(id)!; return { name: u.name, roll: u.roll || "Faculty", branch: u.dept ?? "", owed }; })),
      ],
    });
  }

  /* =============== Reading room =============== */
  {
    const seats = input.seats;
    const uniqueBy = new Map<number, Set<string>>();
    for (const v of V) (uniqueBy.get(keyOf(v.entered)) ?? uniqueBy.set(keyOf(v.entered), new Set()).get(keyOf(v.entered))!).add(v.userId);
    const visitsBy = perBucket(V, (v) => v.entered);
    const dayCounts = tally(V, (v) => dayStart(v.entered));
    const busiest = [...dayCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    const hourCount = tally(V, (v) => parts(v.entered).h);
    const peakHour = [...hourCount.entries()].sort((a, b) => b[1] - a[1])[0];
    const stays = V.filter((v) => v.left !== null).map((v) => (v.left! - v.entered) / 60000);
    // Average people inside the room in each 30-minute slot, over open days
    const slots = 14; // 10:00 to 17:00 in 30-minute steps
    const inside = new Array<number>(slots).fill(0);
    const peakByDay = new Map<number, number[]>();
    for (const v of V) {
      if (v.left === null) continue;
      const day = dayStart(v.entered);
      const arr = peakByDay.get(day) ?? peakByDay.set(day, new Array<number>(slots).fill(0)).get(day)!;
      for (let s = 0; s < slots; s++) {
        const a = day + (10 * 60 + s * 30) * 60000;
        const b = a + 30 * 60000;
        if (v.entered < b && v.left > a) arr[s] += (Math.min(v.left, b) - Math.max(v.entered, a)) / (30 * 60000);
      }
    }
    let peakSeen = 0;
    for (const arr of peakByDay.values()) for (let s = 0; s < slots; s++) { inside[s] += arr[s]; peakSeen = Math.max(peakSeen, arr[s]); }
    const days = Math.max(1, peakByDay.size);
    const heat = [1, 2, 3, 4, 5, 6].map((d) => {
      const row: Row = { day: WEEKDAYS[d] };
      const nDays = new Set(V.filter((v) => parts(v.entered).dow === d).map((v) => dayStart(v.entered))).size;
      for (let h = 10; h <= 16; h++) row[`h${h}`] = round1(ratio(V.filter((v) => parts(v.entered).dow === d && parts(v.entered).h === h).length, nDays));
      return row;
    });
    const visitsPer = tally(V, (v) => v.userId);
    const loanVisitors = new Set<string>();
    const loanDays = new Set(L.map((l) => `${l.userId}|${dayStart(l.issued)}`));
    for (const v of V) if (loanDays.has(`${v.userId}|${dayStart(v.entered)}`)) loanVisitors.add(`${v.userId}|${dayStart(v.entered)}`);
    const branchRows = BRANCHES.map((b) => {
      const ids = new Set(enrolledNow.filter((u) => u.dept === b && u.tier === "Student").map((u) => u.id));
      const vs = V.filter((v) => ids.has(v.userId));
      return { branch: b, students: ids.size, visits: vs.length, visitors: new Set(vs.map((v) => v.userId)).size, perStudent: ratio(vs.length, ids.size) };
    });
    const freq: [string, (n: number) => boolean][] = [["None", (n) => n === 0], ["1–5", (n) => n >= 1 && n <= 5], ["6–20", (n) => n >= 6 && n <= 20], ["21–50", (n) => n >= 21 && n <= 50], ["Over 50", (n) => n > 50]];
    sections.push({
      id: "room",
      title: "Reading room",
      summary: `Footfall and how full the ${seats}-seat reading room gets. Visits come from the entry register.`,
      kpis: [
        kpi("Visits", fmtInt(V.length), { delta: delta(V.length, Vp.length), good: "up" }),
        kpi("Different visitors", fmtInt(visitors.size), { hint: `${fmtPct(pctOf(visitors.size, enrolledNow.length))} of members` }),
        kpi("Per open day", fmtInt(V.length / open), { delta: delta(V.length / open, Vp.length / openPrev), good: "up" }),
        kpi("Peak hour", peakHour ? `${peakHour[0]}:00` : "–"),
        kpi("Average stay", stays.length ? `${Math.round(stays.reduce((s, x) => s + x, 0) / stays.length)} min` : "–"),
        kpi("Busiest day", busiest ? dayLabel(busiest[0] as number) : "–", { hint: busiest ? `${busiest[1]} visits` : undefined }),
        kpi("Fullest moment", `${Math.round(peakSeen)} of ${seats} seats`, { hint: `${fmtPct(pctOf(peakSeen, seats))} full` }),
      ],
      blocks: [
        chart({ id: "visits-trend2", title: `Visits and different visitors, by ${granWord}`, kind: "line", xKey: "label", series: [{ key: "visits", label: "Visits" }, { key: "people", label: "Different people" }], format: "int",
          data: buckets.map((b) => ({ label: b.label, visits: visitsBy.get(b.start) ?? 0, people: uniqueBy.get(b.start)?.size ?? 0 })) }),
        chart({ id: "occupancy", title: "How full the room gets through the day", description: `Average number of people inside, against the ${seats} seats.`, kind: "line", xKey: "time", series: [{ key: "people", label: "People inside" }], format: "dec1",
          reference: { value: seats, label: `${seats} seats` },
          data: inside.map((n, s) => ({ time: `${Math.floor((10 * 60 + s * 30) / 60)}:${(s % 2) * 3}0`, people: round1(n / days) })) }),
        chart({ id: "heatmap", title: "Busy times", description: "Average visits starting in each hour, by weekday.", kind: "heatmap", xKey: "day", series: [10, 11, 12, 13, 14, 15, 16].map((h) => ({ key: `h${h}`, label: `${h}:00` })), format: "dec1", data: heat }),
        chart({ id: "room-branch", title: "Visits per student, by branch", kind: "bar", xKey: "branch", series: [{ key: "perStudent", label: "Visits per student" }], format: "dec1", data: branchRows.map((r) => ({ branch: r.branch, perStudent: round1(r.perStudent) })) }),
        chart({ id: "visit-freq", title: "How often do members visit?", kind: "bar", xKey: "level", series: [{ key: "n", label: "Members" }], format: "int", data: freq.map(([level, test]) => ({ level, n: enrolledNow.filter((u) => test(visitsPer.get(u.id) ?? 0)).length })) }),
        table("room-branch-table", "By branch", [
          { key: "branch", label: "Branch" }, { key: "students", label: "Students", format: "int", align: "right" }, { key: "visitors", label: "Different visitors", format: "int", align: "right" }, { key: "visits", label: "Visits", format: "int", align: "right" }, { key: "perStudent", label: "Visits per student", format: "dec1", align: "right" },
        ], branchRows),
      ],
    });
  }

  /* =============== Departments =============== */
  {
    const students = enrolledNow.filter((u) => u.tier === "Student");
    const rows = BRANCHES.map((b) => {
      const list = students.filter((u) => u.dept === b);
      const ids = new Set(list.map((u) => u.id));
      const ls = L.filter((l) => ids.has(l.userId));
      const rs = R.filter((l) => ids.has(l.userId));
      const lt = rs.filter(late);
      const vs = V.filter((v) => ids.has(v.userId));
      const fs = F.filter((f) => ids.has(f.userId));
      return {
        branch: b, name: BRANCH_NAME[b], students: list.length, borrowers: new Set(ls.map((l) => l.userId)).size, loans: ls.length, perStudent: ratio(ls.length, list.length),
        share: pctOf(new Set(ls.map((l) => l.userId)).size, list.length), visitsPer: ratio(vs.length, list.length), lateRate: pctOf(lt.length, rs.length), finesPer: ratio(fs.reduce((s, f) => s + f.original, 0), list.length),
        requests: RS.filter((r) => ids.has(r.userId)).length, wishlists: input.wishlist.filter((w) => ids.has(w.userId)).length,
      };
    });
    const mix = BRANCHES.map((b) => {
      const ids = new Set(students.filter((u) => u.dept === b).map((u) => u.id));
      const ls = L.filter((l) => ids.has(l.userId));
      const row: Row = { branch: b };
      for (const m of MATERIALS) row[m] = ls.filter((l) => bk(l)?.material === m).length;
      return row;
    });
    const heat = BRANCHES.map((b) => {
      const row: Row = { branch: b };
      for (const y of [1, 2, 3, 4]) {
        const list = students.filter((u) => u.dept === b && yearAt(u, to) === y);
        const ids = new Set(list.map((u) => u.id));
        row[`y${y}`] = round1(ratio(L.filter((l) => ids.has(l.userId)).length, list.length));
      }
      return row;
    });
    const best = [...rows].sort((a, b) => b.perStudent - a.perStudent)[0];
    sections.push({
      id: "departments",
      title: "Department comparison",
      summary: "The five branches side by side, adjusted for how many students each has.",
      kpis: [
        kpi("Most loans per student", best && best.students ? best.branch : "–", { hint: best ? `${fmtDec(best.perStudent)} per student` : undefined }),
        kpi("Students covered", fmtInt(students.length)),
        kpi("Loans to students", fmtInt(L.filter((l) => byId.get(l.userId)?.tier === "Student").length)),
        kpi("Visits by students", fmtInt(V.filter((v) => byId.get(v.userId)?.tier === "Student").length)),
      ],
      blocks: [
        chart({ id: "dept-loans", title: "Loans per student", kind: "bar", xKey: "branch", series: [{ key: "v", label: "Loans per student" }], format: "dec1", data: rows.map((r) => ({ branch: r.branch, v: round1(r.perStudent) })) }),
        chart({ id: "dept-share", title: "Students who borrowed (%)", kind: "bar", xKey: "branch", series: [{ key: "v", label: "Borrowed at least once" }], format: "pct", data: rows.map((r) => ({ branch: r.branch, v: Math.round(r.share) })) }),
        chart({ id: "dept-visits", title: "Visits per student", kind: "bar", xKey: "branch", series: [{ key: "v", label: "Visits per student" }], format: "dec1", data: rows.map((r) => ({ branch: r.branch, v: round1(r.visitsPer) })) }),
        chart({ id: "dept-fines", title: "Fines charged per student", kind: "bar", xKey: "branch", series: [{ key: "v", label: "₹ per student" }], format: "money", data: rows.map((r) => ({ branch: r.branch, v: Math.round(r.finesPer) })) }),
        chart({ id: "dept-mix", title: "What each branch borrows", kind: "stacked", xKey: "branch", series: MATERIALS.map((m) => ({ key: m, label: MATERIAL_LABEL[m] })), format: "int", data: mix }),
        chart({ id: "dept-heat", title: "Loans per student, by branch and year", kind: "heatmap", xKey: "branch", series: [1, 2, 3, 4].map((y) => ({ key: `y${y}`, label: `Year ${y}` })), format: "dec1", data: heat }),
        table("dept-table", "Side by side", [
          { key: "name", label: "Branch" }, { key: "students", label: "Students", format: "int", align: "right" }, { key: "borrowers", label: "Borrowers", format: "int", align: "right" }, { key: "share", label: "Share", format: "pct", align: "right" },
          { key: "loans", label: "Loans", format: "int", align: "right" }, { key: "perStudent", label: "Loans / student", format: "dec1", align: "right" }, { key: "visitsPer", label: "Visits / student", format: "dec1", align: "right" },
          { key: "lateRate", label: "Late rate", format: "pct", align: "right" }, { key: "finesPer", label: "Fines / student", format: "money", align: "right" }, { key: "requests", label: "Waiting-list requests", format: "int", align: "right" }, { key: "wishlists", label: "Wishlist entries", format: "int", align: "right" },
        ], rows),
      ],
    });
  }

  return { generatedAt: new Date(now).toISOString(), filters, rangeLabel, previousLabel, population: enrolledNow.length, sections };
}

export type { Block };
