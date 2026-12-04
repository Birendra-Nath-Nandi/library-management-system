/**
 * lib/policy.ts
 * Borrowing limits by kind of member and kind of item, and the library's opening calendar.
 */
import type { Book, LibrarySettings, Material, PolicyRule, User } from "@/types/library";

export const memberGroup = (u: Pick<User, "tier">): PolicyRule["group"] => (u.tier === "Student" ? "student" : "staff");

export function policyFor(settings: LibrarySettings, user: Pick<User, "tier">, material: Material): PolicyRule {
  const group = memberGroup(user);
  return settings.policies.find((p) => p.group === group && p.material === material) ?? { group, material, max: 0, days: 0, renewable: false };
}

export const bookMaterial = (b: Pick<Book, "material">): Material => b.material ?? "text";

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function isOpenDay(d: Date, settings: Pick<LibrarySettings, "closedWeekdays" | "holidays">): boolean {
  if (settings.closedWeekdays.includes(d.getDay())) return false;
  const key = ymd(d);
  return !settings.holidays.some((h) => h.date === key);
}

/** The first open day on or after `d` (gives up after 14 days so a badly set calendar can't loop forever). */
export function nextOpenDay(d: Date, settings: Pick<LibrarySettings, "closedWeekdays" | "holidays">): Date {
  const out = new Date(d);
  for (let i = 0; i < 14 && !isOpenDay(out, settings); i++) out.setDate(out.getDate() + 1);
  return out;
}

/** Due date: `days` after `from`, moved to the next day the library is open, at closing time. */
export function dueDate(from: Date, days: number, settings: LibrarySettings): string {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  const open = nextOpenDay(d, settings);
  open.setHours(settings.closeHour, 0, 0, 0);
  return open.toISOString();
}

/** Extra time a renewal adds, counted from the current due date. */
export function renewedDue(currentDue: string, days: number, settings: LibrarySettings): string {
  const d = new Date(currentDue);
  d.setDate(d.getDate() + days);
  const open = nextOpenDay(d, settings);
  open.setHours(settings.closeHour, 0, 0, 0);
  return open.toISOString();
}

export function describePolicy(p: PolicyRule): string {
  if (p.max === 0) return "Can't be taken out";
  const days = p.days === 1 ? "1 day" : `${p.days} days`;
  return `Up to ${p.max} for ${days}`;
}
