import { getActiveLoans, getPendingFineTotal, getReadyHolds } from "@/lib/rules";
import type { LibraryData } from "@/types/library";

/** Cheap invariant helper used by the Phase 1 verification script and handy in dev tools. */
export function auditInventory(s: LibraryData): string[] {
  const problems: string[] = [];
  for (const b of s.books) {
    const out = getActiveLoans(s.loans, { bookId: b.id }).length;
    if (b.availableCopies + out > b.totalCopies) problems.push(`${b.title}: available + on-loan exceeds total`);
    if (b.availableCopies < 0) problems.push(`${b.title}: negative available copies`);
    if (getReadyHolds(s.reservations, b.id).length > b.availableCopies) problems.push(`${b.title}: more holds than shelf copies`);
  }
  const byBook = new Map<string, { total: number; available: number }>();
  for (const c of s.copies) {
    const t = byBook.get(c.bookId) ?? { total: 0, available: 0 };
    if (c.status === "available") { t.total++; t.available++; } else if (c.status === "on_loan") t.total++;
    byBook.set(c.bookId, t);
  }
  const copyById = new Map(s.copies.map((c) => [c.id, c]));
  for (const b of s.books) {
    const t = byBook.get(b.id) ?? { total: 0, available: 0 };
    if (t.total !== b.totalCopies || t.available !== b.availableCopies) problems.push(`${b.title}: copy counts don't match the copies`);
  }
  for (const l of s.loans) {
    if (l.returnedAt) continue;
    const c = l.copyId ? copyById.get(l.copyId) : undefined;
    if (!c || c.status !== "on_loan") problems.push(`Loan ${l.id}: its copy isn't marked on loan`);
  }
  for (const u of s.users) {
    if (getPendingFineTotal(s.fines, u.id) < 0) problems.push(`${u.name}: negative fines`);
  }
  return problems;
}
