/**
 * data/demo/people.ts
 * Everyone in the demo college: current students, past batches (alumni), students who left, faculty and library staff.
 *
 * Current numbers follow the college's real intake (CSE 120, ME 90, CE 60, EE 60, ECE 30 seats a year). About 73% of the
 * 1,440 seats are filled. Regular students drop out mostly after first year; vacated seats are filled by lateral entry
 * in the second year, more so in Mechanical and Civil.
 */
import { avatarFor } from "@/lib/avatar";
import { FEMALE_NAMES, MALE_NAMES, SURNAMES } from "@/lib/names";
import { buildReg, buildRoll, currentSemester } from "@/lib/makaut";
import { nextMemberCode } from "@/lib/rules";
import type { DepartmentCode, Gender, User } from "@/types/library";
import { between, chance, type Rand, logNormal, pick, weightedPick } from "@/data/demo/rng";

export const BRANCHES: DepartmentCode[] = ["CSE", "ECE", "ME", "CE", "EE"];

/** Students now in years 1 to 4, per branch */
export const CURRENT_BY_YEAR: Record<DepartmentCode, [number, number, number, number]> = {
  CSE: [116, 100, 92, 84],
  ECE: [29, 25, 23, 21],
  ME: [62, 58, 54, 50],
  CE: [42, 42, 40, 38],
  EE: [51, 45, 41, 37],
};
/** Share of years 2 to 4 that entered laterally */
const LATERAL_SHARE: Record<DepartmentCode, number> = { CSE: 0.3, ECE: 0.3, ME: 0.5, CE: 0.5, EE: 0.4 };
const FEMALE_SHARE: Record<DepartmentCode, number> = { CSE: 0.36, ECE: 0.32, EE: 0.2, ME: 0.06, CE: 0.14 };
/** How a batch's dropouts split across the year-ends: most leave after first year */
const DROPOUT_SPLIT = [0.78, 0.14, 0.08];

export type PersonKind = "current" | "alumni" | "left";

export interface Person {
  user: User;
  dob: Date;
  admissionYear: number;
  lateral: boolean;
  kind: PersonKind;
  /** How much they borrow compared with an average student */
  propensity: number;
  /** Chance a given loan comes back late */
  lateProb: number;
  joinAt: Date;
  leaveAt: Date | null;
}

export interface People {
  students: Person[];
  staff: User[];
  faculty: User[];
  passwords: Record<string, string>;
}

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 10, 0, 0);

export function academicYearStart(now: Date): number {
  return now.getMonth() + 1 >= 7 ? now.getFullYear() : now.getFullYear() - 1;
}

interface Batch {
  dept: DepartmentCode;
  admissionYear: number;
  lateral: boolean;
  survivors: number;
  leavers: number;
  /** Number of year-ends this batch has already been through */
  transitions: number;
  graduated: boolean;
}

function planBatches(now: Date, rand: Rand): Batch[] {
  const A = academicYearStart(now);
  const out: Batch[] = [];
  for (const dept of BRANCHES) {
    const years = CURRENT_BY_YEAR[dept];
    const first = years[0];
    // Current batches, years 1 to 4, then three graduated batches
    const slots: { year: number; total: number; graduated: boolean }[] = [
      ...years.map((total, i) => ({ year: i + 1, total, graduated: false })),
      ...[5, 6, 7].map((year) => ({ year, total: Math.round(years[3] * (0.94 + rand() * 0.2)), graduated: true })),
    ];
    for (const slot of slots) {
      const regAdm = A - (slot.year - 1);
      const lateralShare = slot.year === 1 ? 0 : LATERAL_SHARE[dept] * (0.9 + rand() * 0.2);
      const lat = Math.round(slot.total * lateralShare);
      const reg = slot.total - lat;
      const transitions = slot.graduated ? 3 : slot.year - 1;
      // Regular batches start near the first-year size and shrink; laterals lose far fewer
      const r0 = slot.year === 1 ? reg : Math.max(reg + 4, Math.round(first * (0.93 + rand() * 0.14)));
      out.push({ dept, admissionYear: regAdm, lateral: false, survivors: reg, leavers: r0 - reg, transitions, graduated: slot.graduated });
      if (lat > 0) {
        const lateralJoin = regAdm + 1;
        out.push({ dept, admissionYear: lateralJoin, lateral: true, survivors: lat, leavers: Math.round(lat * 0.07 * rand() * 2), transitions: Math.max(0, transitions - 1), graduated: slot.graduated });
      }
    }
  }
  return out;
}

export function buildPeople(now: Date, rand: Rand): People {
  const A = academicYearStart(now);
  const batches = planBatches(now, rand);
  const usedNames = new Set<string>(["Aarav Sharma"]);
  const newName = (gender: Gender) => {
    for (;;) {
      const n = `${pick(rand, gender === "female" ? FEMALE_NAMES : MALE_NAMES)} ${pick(rand, SURNAMES)}`;
      if (!usedNames.has(n)) {
        usedNames.add(n);
        return n;
      }
    }
  };

  interface Draft extends Omit<Person, "user"> { name: string; gender: Gender; dept: DepartmentCode; roll?: string; reg?: string; isDemo?: boolean }
  const drafts: Draft[] = [];

  for (const b of batches) {
    const total = b.survivors + b.leavers;
    const regYear = b.lateral ? b.admissionYear - 1 : b.admissionYear;
    const joinYear = b.admissionYear;
    const gradYear = b.lateral ? joinYear + 3 : joinYear + 4;
    // Dates the leavers go, spread over the year-ends the batch has passed
    const leaveDates: Date[] = [];
    if (b.leavers > 0 && b.transitions > 0) {
      const weights = DROPOUT_SPLIT.slice(0, b.transitions);
      for (let i = 0; i < b.leavers; i++) {
        const t = weightedPick(rand, weights.map((_, k) => k), weights);
        const base = (b.lateral ? joinYear : regYear) + 1 + t;
        leaveDates.push(at(base, 6 + between(rand, 0, 2), between(rand, 1, 28)));
      }
    } else {
      for (let i = 0; i < b.leavers; i++) leaveDates.push(at(joinYear + 1, 7, between(rand, 1, 28)));
    }
    for (let i = 0; i < total; i++) {
      const left = i >= b.survivors;
      const female = chance(rand, FEMALE_SHARE[b.dept] * (b.lateral ? 0.7 : 1));
      const gender: Gender = female ? "female" : "male";
      const ageBase = b.lateral ? 20 : 18;
      const dobYear = joinYear - ageBase - weightedPick(rand, [0, 1, 2], b.lateral ? [0.55, 0.33, 0.12] : [0.62, 0.28, 0.1]);
      const joinAt = at(joinYear, 8, between(rand, 1, 25));
      const leaveAt = left ? leaveDates[i - b.survivors] : b.graduated ? at(gradYear, 7, between(rand, 18, 30)) : null;
      const kind: PersonKind = left ? "left" : b.graduated ? "alumni" : "current";
      drafts.push({
        name: newName(gender), gender, dept: b.dept, kind, lateral: b.lateral, admissionYear: joinYear,
        dob: new Date(Date.UTC(dobYear, between(rand, 0, 11), between(rand, 1, 28))),
        propensity: logNormal(rand, 0.95) * (left ? 0.55 : 1) * (chance(rand, 0.16) ? 0.04 : 1),
        lateProb: Math.min(0.5, 0.11 * logNormal(rand, 0.6)),
        joinAt, leaveAt,
      });
    }
  }

  // The demo student: a 4th-year regular CSE student
  const demoIdx = drafts.findIndex((d) => d.kind === "current" && d.dept === "CSE" && !d.lateral && d.admissionYear === A - 3);
  drafts[demoIdx] = { ...drafts[demoIdx], name: "Aarav Sharma", gender: "male", dob: new Date(Date.UTC(A - 3 - 20, 4, 14)), isDemo: true, propensity: 2.4, lateProb: 0.08 };
  const [demo] = drafts.splice(demoIdx, 1);
  drafts.unshift(demo);

  // Roll numbers are counted per branch and admission year: regular students first, laterals after
  const intakeBase = new Map<string, number>();
  const taken = new Map<string, Set<number>>();
  for (const d of drafts) {
    const key = `${d.dept}${d.admissionYear}`;
    if (!intakeBase.has(key)) {
      const regulars = drafts.filter((x) => `${x.dept}${x.admissionYear}` === key && !x.lateral).length;
      intakeBase.set(key, regulars + between(rand, 3, 10));
    }
    const base = intakeBase.get(key)!;
    const [lo, hi] = d.lateral ? [base + 1, base + 1 + drafts.filter((x) => `${x.dept}${x.admissionYear}` === key && x.lateral).length + 8] : [1, base];
    const set = taken.get(`${key}${d.lateral}`) ?? new Set<number>();
    taken.set(`${key}${d.lateral}`, set);
    let s = d.isDemo ? 14 : 0;
    while (!s || set.has(s)) s = between(rand, lo, hi);
    set.add(s);
    d.roll = buildRoll(d.dept, d.admissionYear, s);
  }
  // Registration numbers run across the college, handed out alphabetically within each batch
  const groups = new Map<string, Draft[]>();
  for (const d of drafts) {
    const k = `${d.admissionYear}${d.lateral}`;
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  for (const g of groups.values()) {
    const [lo, hi] = g[0].lateral ? [108, 520] : [1, 760];
    const regYear = g[0].lateral ? g[0].admissionYear : g[0].admissionYear;
    const fixed = g.find((d) => d.isDemo);
    const nums = new Set<number>();
    while (nums.size < g.length - (fixed ? 1 : 0)) {
      const n = between(rand, lo, hi);
      if (!(fixed && n === 36)) nums.add(n);
    }
    const sorted = [...nums].sort((a, b) => a - b);
    g.filter((d) => d !== fixed).sort((a, b) => a.name.localeCompare(b.name)).forEach((d, i) => (d.reg = buildReg(regYear, d.lateral, sorted[i])));
    if (fixed) fixed.reg = buildReg(regYear, false, 36);
  }

  // Turn drafts into users, oldest first so member codes follow joining order
  const order = [...drafts].sort((a, b) => a.joinAt.getTime() - b.joinAt.getTime());
  const users: User[] = [];
  const students: Person[] = [];
  const passwords: Record<string, string> = {};
  const idOf = new Map<Draft, string>();
  drafts.forEach((d, i) => idOf.set(d, `u-s${String(i + 1).padStart(3, "0")}`));
  const pad = (n: number) => String(n).padStart(2, "0");
  for (const d of order) {
    const id = idOf.get(d)!;
    const sem = d.kind === "current" ? currentSemester(d.admissionYear, d.lateral, now) : null;
    const user: User = {
      id,
      memberCode: nextMemberCode(users, d.joinAt),
      name: d.name,
      email: "",
      role: "member",
      tier: "Student",
      gender: d.gender,
      staffRole: null,
      leftAt: d.kind === "current" ? null : d.leaveAt!.toISOString(),
      department: d.dept,
      semester: sem,
      rollNo: d.roll!,
      regNo: d.reg!,
      status: d.kind === "current" ? "active" : d.kind === "alumni" ? "alumni" : "left",
      phone: `+91 ${pick(rand, [6, 7, 8, 9])}${String(between(rand, 0, 999999999)).padStart(9, "0").replace(/^(\d{4})(\d{5})$/, "$1$2")}`,
      avatarUrl: avatarFor(d.name, d.gender),
      joinedAt: d.joinAt.toISOString(),
      annualReadingGoal: pick(rand, [8, 10, 10, 12, 12, 15, 20]),
    };
    users.push(user);
    if (d.kind === "current") passwords[id] = `${pad(d.dob.getUTCDate())}${pad(d.dob.getUTCMonth() + 1)}${d.dob.getUTCFullYear()}`;
    students.push({ user, dob: d.dob, admissionYear: d.admissionYear, lateral: d.lateral, kind: d.kind, propensity: d.propensity, lateProb: d.lateProb, joinAt: d.joinAt, leaveAt: d.leaveAt });
  }

  /* ---------------- library staff and faculty ---------------- */
  const staffBase = { role: "admin" as const, tier: "Staff" as const, gender: "female" as const, department: null, semester: null, rollNo: "", regNo: "", status: "active" as const, leftAt: null, annualReadingGoal: 24 };
  const staff: User[] = [
    { ...staffBase, id: "u-admin", memberCode: "MIT-2012-0001", name: "Archana Dey", email: "librarian@mitbishnupur.ac.in", staffRole: "librarian", phone: "", avatarUrl: avatarFor("Archana Dey", "female"), joinedAt: at(2012, 7, 2).toISOString() },
    { ...staffBase, id: "u-asst", memberCode: "MIT-2016-0002", name: "Puja Barik", email: "pbarik@mitbishnupur.ac.in", staffRole: "assistant", phone: "", avatarUrl: avatarFor("Puja Barik", "female"), joinedAt: at(2016, 8, 16).toISOString() },
  ];
  passwords["u-admin"] = "admin123";
  passwords["u-asst"] = "admin123";

  const faculty: User[] = [];
  const facultyDepts: DepartmentCode[] = [...Array(10).fill("CSE"), ...Array(6).fill("ECE"), ...Array(6).fill("EE"), ...Array(8).fill("ME"), ...Array(6).fill("CE")];
  facultyDepts.forEach((dept, i) => {
    const gender: Gender = chance(rand, FEMALE_SHARE[dept] + 0.12) ? "female" : "male";
    const name = `${chance(rand, 0.45) ? "Dr. " : ""}${newName(gender)}`;
    const email = `${name.replace(/^Dr\. /, "").toLowerCase().replace(/[^a-z ]/g, "").replace(/ /g, ".")}@mit.demo`;
    const id = `u-f${String(i + 1).padStart(2, "0")}`;
    faculty.push({
      id, memberCode: `MIT-${2008 + (i % 14)}-${9001 + i}`, name, email, role: "member", tier: "Faculty", gender, staffRole: null, leftAt: null,
      department: dept, semester: null, rollNo: "", regNo: "", status: "active", phone: "", avatarUrl: avatarFor(name, gender),
      joinedAt: at(2008 + (i % 14), 7, between(rand, 1, 28)).toISOString(), annualReadingGoal: 10,
    });
    passwords[id] = "faculty123";
  });

  return { students, staff, faculty, passwords };
}
