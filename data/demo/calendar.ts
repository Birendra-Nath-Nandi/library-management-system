/**
 * data/demo/calendar.ts
 * The library's closed days (approximate dates for West Bengal holidays) and how busy each time of year is.
 * Sundays are closed in settings.closedWeekdays; this list covers the holidays.
 */
import type { Holiday } from "@/types/library";

const r = (name: string, ...dates: string[]): Holiday[] => dates.map((date) => ({ date, name }));

export const HOLIDAYS: Holiday[] = [
  ...r("Netaji Jayanti", "2024-01-23", "2025-01-23", "2026-01-23", "2027-01-23"),
  ...r("Republic Day", "2024-01-26", "2025-01-26", "2026-01-26", "2027-01-26"),
  ...r("Saraswati Puja", "2024-02-14", "2025-02-02", "2027-02-11"),
  ...r("Dol Jatra / Holi", "2024-03-25", "2025-03-14", "2026-03-04", "2027-03-22"),
  ...r("Good Friday", "2024-03-29", "2025-04-18", "2026-04-03", "2027-03-26"),
  ...r("Eid ul-Fitr", "2024-04-11", "2025-03-31", "2026-03-21", "2027-03-10"),
  ...r("Poila Boishakh", "2024-04-15", "2025-04-15", "2026-04-15", "2027-04-15"),
  ...r("May Day", "2024-05-01", "2025-05-01", "2026-05-01", "2027-05-01"),
  ...r("Rabindra Jayanti", "2024-05-09", "2025-05-09", "2026-05-09", "2027-05-09"),
  ...r("Buddha Purnima", "2024-05-23", "2025-05-12", "2027-05-20"),
  ...r("Eid ul-Adha", "2024-06-17", "2025-06-07", "2026-05-27", "2027-05-17"),
  ...r("Muharram", "2024-07-17", "2025-07-06", "2026-06-26", "2027-06-16"),
  ...r("Independence Day", "2024-08-15", "2025-08-15", "2026-08-15", "2027-08-15"),
  ...r("Janmashtami", "2024-08-26", "2025-08-16", "2026-09-04", "2027-08-25"),
  ...r("Gandhi Jayanti", "2024-10-02", "2026-10-02", "2027-10-02"),
  ...r("Durga Puja", "2024-10-09", "2024-10-10", "2024-10-11", "2024-10-12", "2024-10-13", "2025-09-29", "2025-09-30", "2025-10-01", "2025-10-02", "2025-10-03", "2026-10-17", "2026-10-19", "2026-10-20", "2026-10-21", "2027-10-07", "2027-10-08", "2027-10-09", "2027-10-10"),
  ...r("Kali Puja", "2024-10-31", "2025-10-20", "2026-11-08", "2027-10-29"),
  ...r("Bhai Phota", "2024-11-03", "2025-10-23", "2026-11-10", "2027-10-31"),
  ...r("Christmas Day", "2023-12-25", "2024-12-25", "2025-12-25", "2026-12-25", "2027-12-25"),
];

/** How busy a month is relative to an average one: exams in Nov/Dec and Apr/May, breaks in Oct and Jun/Jul. */
const MONTH_WEIGHT = [1.15, 1.15, 1.05, 1.25, 1.5, 0.55, 0.45, 0.95, 1.2, 0.7, 1.3, 1.2];
const WEEKDAY_WEIGHT = [0, 1.15, 1.05, 1, 1, 0.95, 0.7];

export function dayWeight(d: Date): number {
  // Build-up before exams inside each month: the last third is busier
  const dom = d.getDate();
  const exam = [3, 4, 10, 11].includes(d.getMonth()) ? 1 + 0.25 * Math.max(0, (dom - 10) / 20) : 1;
  return MONTH_WEIGHT[d.getMonth()] * WEEKDAY_WEIGHT[d.getDay()] * exam;
}

/** Hour-of-day curve for a 10:00 to 17:00 day: busy before and after lunch, quiet at 1 pm. */
const HOUR_WEIGHT = [0.7, 1.1, 1.3, 1.2, 0.6, 1.1, 1.0];
export function pickHour(rand: () => number): number {
  const total = HOUR_WEIGHT.reduce((a, b) => a + b, 0);
  let x = rand() * total;
  for (let i = 0; i < HOUR_WEIGHT.length; i++) {
    x -= HOUR_WEIGHT[i];
    if (x <= 0) return 10 + i;
  }
  return 10;
}

export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
