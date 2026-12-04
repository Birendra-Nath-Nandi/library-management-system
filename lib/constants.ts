import { buildRoll } from "@/lib/makaut";
import type { LibrarySettings, Role } from "@/types/library";


/** Alerts fire when a loan is due within this many days */
export const DUE_SOON_DAYS = 3;

/** Borrowing rules printed in the library's own handbook */
export const DEFAULT_POLICIES: LibrarySettings["policies"] = [
  { group: "student", material: "text", max: 3, days: 10, renewable: true },
  { group: "student", material: "book_bank", max: 2, days: 180, renewable: false },
  { group: "student", material: "reference", max: 3, days: 1, renewable: false },
  { group: "student", material: "question_paper", max: 6, days: 1, renewable: false },
  { group: "student", material: "departmental", max: 0, days: 0, renewable: false },
  { group: "staff", material: "text", max: 5, days: 180, renewable: true },
  { group: "staff", material: "book_bank", max: 0, days: 0, renewable: false },
  { group: "staff", material: "reference", max: 3, days: 1, renewable: false },
  { group: "staff", material: "question_paper", max: 3, days: 1, renewable: false },
  { group: "staff", material: "departmental", max: 0, days: 0, renewable: false },
];

export const DEFAULT_SETTINGS: LibrarySettings = {
  policies: DEFAULT_POLICIES,
  maxRenewals: 2,
  dailyLateFee: 2,
  fineBlockThreshold: 50,
  holdWindowDays: 3,
  closedWeekdays: [0],
  openHour: 10,
  closeHour: 17,
  holidays: [],
};

/** Accounts used by the 1-click demo role switcher and the login screen hints */
export const DEMO_ADMIN_ID = "u-admin";
export const DEMO_MEMBER_ID = "u-s001";
/** The demo student's sign-in: a 4th-year CSE student, born 14 May 2003 */
const academicYear = (d = new Date()) => (d.getMonth() + 1 >= 7 ? d.getFullYear() : d.getFullYear() - 1);
export const DEMO_STUDENT_ROLL = buildRoll("CSE", academicYear() - 3, 14);
export const DEMO_STUDENT_PASSWORD = `1405${academicYear() - 3 - 20}`;

export const ROLE_HOME: Record<Role, string> = {
  admin: "/admin/dashboard",
  member: "/dashboard",
};

export const MAX_ACTIVITY_ENTRIES = 100;
