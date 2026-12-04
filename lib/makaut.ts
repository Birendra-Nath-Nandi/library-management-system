/**
 * lib/makaut.ts
 * How MAKAUT numbers students at Mallabhum Institute of Technology (college code 158).
 *
 *   University roll number (11 digits)   158 | 001 | 23 | 028
 *                                        college | branch | admission year | branch serial
 *   Registration number (12 digits)      23 | 158 | 01 | 1 | 0029
 *                                        year | college | B.Tech | 1 regular / 2 lateral | college serial
 *
 * Students sign in with the roll number. The first password is their birth date as DDMMYYYY.
 */
import type { DepartmentCode } from "@/types/library";

export const COLLEGE_CODE = "158";

/** Digits 4-6 of the roll number. Add a branch here when its numbers are known. */
export const STREAM_CODES: Record<DepartmentCode, string> = { CSE: "001", ECE: "003", ME: "007", CE: "013", EE: "016" };
const DEPT_BY_STREAM = Object.fromEntries(Object.entries(STREAM_CODES).map(([d, c]) => [c, d as DepartmentCode])) as Record<string, DepartmentCode>;

export const cleanNumber = (raw: string) => raw.replace(/[\s-]/g, "");

export interface ParsedRoll {
  department: DepartmentCode;
  /** Four-digit year, e.g. 2023 */
  admissionYear: number;
  serial: number;
}

export function parseRoll(raw: string): ParsedRoll | string {
  const roll = cleanNumber(raw);
  if (!/^\d{11}$/.test(roll)) return "A roll number has 11 digits.";
  if (roll.slice(0, 3) !== COLLEGE_CODE) return `Roll numbers at MIT start with ${COLLEGE_CODE}.`;
  const department = DEPT_BY_STREAM[roll.slice(3, 6)];
  if (!department) return `Branch code ${roll.slice(3, 6)} isn't one of MIT's courses.`;
  const serial = Number(roll.slice(8));
  if (serial < 1) return "The last three digits can't be 000.";
  return { department, admissionYear: 2000 + Number(roll.slice(6, 8)), serial };
}

export interface ParsedReg {
  year: number;
  lateral: boolean;
  serial: number;
}

export function parseReg(raw: string): ParsedReg | string {
  const reg = cleanNumber(raw);
  if (!/^\d{12}$/.test(reg)) return "A registration number has 12 digits.";
  if (reg.slice(2, 5) !== COLLEGE_CODE) return `Registration numbers at MIT have ${COLLEGE_CODE} in the 3rd to 5th digits.`;
  if (reg.slice(5, 7) !== "01") return "Digits 6 and 7 should be 01 for B.Tech.";
  const mode = reg[7];
  if (mode !== "1" && mode !== "2") return "The 8th digit should be 1 (regular) or 2 (lateral entry).";
  return { year: 2000 + Number(reg.slice(0, 2)), lateral: mode === "2", serial: Number(reg.slice(8)) };
}

export interface StudentNumbers {
  roll: string;
  reg: string;
  department: DepartmentCode;
  admissionYear: number;
  lateral: boolean;
}

/** Checks a roll number and registration number and that they agree with each other. Returns the facts they encode. */
export function parseStudentNumbers(rollRaw: string, regRaw: string): StudentNumbers | string {
  const roll = parseRoll(rollRaw);
  if (typeof roll === "string") return roll;
  const reg = parseReg(regRaw);
  if (typeof reg === "string") return reg;
  if (reg.year !== roll.admissionYear) return "The registration number and roll number show different years.";
  return { roll: cleanNumber(rollRaw), reg: cleanNumber(regRaw), department: roll.department, admissionYear: roll.admissionYear, lateral: reg.lateral };
}

export const buildRoll = (department: DepartmentCode, admissionYear: number, serial: number) =>
  `${COLLEGE_CODE}${STREAM_CODES[department]}${String(admissionYear % 100).padStart(2, "0")}${String(serial).padStart(3, "0")}`;

export const buildReg = (year: number, lateral: boolean, serial: number) =>
  `${String(year % 100).padStart(2, "0")}${COLLEGE_CODE}01${lateral ? 2 : 1}${String(serial).padStart(4, "0")}`;

/**
 * The semester a student is in on a given day. MAKAUT's odd semesters run from July to December and
 * the even ones from January to June. Lateral entrants start in the 3rd semester. Returns null once the
 * 8th semester is over (graduated) or if the date is before admission.
 */
export function currentSemester(admissionYear: number, lateral: boolean, today: Date = new Date()): number | null {
  const month = today.getMonth() + 1;
  const academicYear = month >= 7 ? today.getFullYear() : today.getFullYear() - 1;
  const sem = (academicYear - admissionYear) * 2 + (month >= 7 ? 1 : 2) + (lateral ? 2 : 0);
  return sem >= 1 && sem <= 8 ? sem : null;
}

/** Reads a birth date written as DD/MM/YYYY, DD-MM-YYYY, DDMMYYYY or YYYY-MM-DD. Returns the DDMMYYYY password, or null. */
export function defaultPasswordFromDob(raw: string): string | null {
  const s = raw.trim();
  let d: string, m: string, y: string;
  let match = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(s);
  if (match) [, d, m, y] = match;
  else if ((match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [, y, m, d] = match;
  else if ((match = /^(\d{2})(\d{2})(\d{4})$/.exec(s))) [, d, m, y] = match;
  else return null;
  const day = Number(d), month = Number(m), year = Number(y);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  if (year < 1950 || year > new Date().getFullYear() - 14) return null;
  return `${String(day).padStart(2, "0")}${String(month).padStart(2, "0")}${year}`;
}
