/**
 * lib/engine/copies.ts
 * Physical copies. A title's totalCopies / availableCopies are always recomputed from its copies, so
 * the two can never drift apart.
 */
import { createId } from "@/lib/id";
import type { Book, Copy, ID, Loan } from "@/types/library";

export const BARCODE_PREFIX = "MIT-";
export const formatBarcode = (n: number) => `${BARCODE_PREFIX}${String(n).padStart(7, "0")}`;
export const barcodeNumber = (barcode: string) => parseInt(barcode.replace(/\D/g, ""), 10) || 0;

export function nextBarcodeNumber(copies: Copy[]): number {
  let max = 0;
  for (const c of copies) {
    const n = barcodeNumber(c.barcode);
    if (n > max) max = n;
  }
  return max + 1;
}

export function newCopies(bookId: ID, count: number, start: number, at: string): Copy[] {
  return Array.from({ length: count }, (_, i) => ({ id: createId("c"), bookId, barcode: formatBarcode(start + i), status: "available" as const, acquiredAt: at }));
}

/** Copies still in circulation (on the shelf or out on loan). Lost, damaged and withdrawn ones are not counted. */
export const inCirculation = (c: Copy) => c.status === "available" || c.status === "on_loan";

export function countsFor(copies: Copy[], bookId: ID): { total: number; available: number } {
  let total = 0, available = 0;
  for (const c of copies) {
    if (c.bookId !== bookId) continue;
    if (c.status === "available") { total++; available++; }
    else if (c.status === "on_loan") total++;
  }
  return { total, available };
}

/** Rewrites totalCopies/availableCopies on the given books from the copies list. */
export function syncCounts(books: Book[], copies: Copy[], only?: Set<ID>): Book[] {
  const tally = new Map<ID, { total: number; available: number }>();
  for (const c of copies) {
    if (only && !only.has(c.bookId)) continue;
    const t = tally.get(c.bookId) ?? { total: 0, available: 0 };
    if (c.status === "available") { t.total++; t.available++; }
    else if (c.status === "on_loan") t.total++;
    tally.set(c.bookId, t);
  }
  return books.map((b) => {
    if (only && !only.has(b.id)) return b;
    const t = tally.get(b.id) ?? { total: 0, available: 0 };
    return t.total === b.totalCopies && t.available === b.availableCopies ? b : { ...b, totalCopies: t.total, availableCopies: t.available };
  });
}

/** First available copy of a title, or the one with this barcode if given. */
export function pickCopy(copies: Copy[], bookId: ID, barcode?: string): Copy | null {
  if (barcode) {
    const wanted = barcode.trim().toUpperCase();
    return copies.find((c) => c.bookId === bookId && c.barcode === wanted && c.status === "available") ?? null;
  }
  return copies.find((c) => c.bookId === bookId && c.status === "available") ?? null;
}

/** Makes a title have `total` circulating copies by adding new ones or withdrawing shelf copies. Returns null if it can't shrink that far. */
export function resizeCopies(copies: Copy[], bookId: ID, total: number, at: string): Copy[] | null {
  const now = countsFor(copies, bookId).total;
  if (total === now) return copies;
  if (total > now) return [...copies, ...newCopies(bookId, total - now, nextBarcodeNumber(copies), at)];
  let drop = now - total;
  const out = [...copies];
  for (let i = out.length - 1; i >= 0 && drop > 0; i--) {
    if (out[i].bookId === bookId && out[i].status === "available") {
      out[i] = { ...out[i], status: "withdrawn" };
      drop--;
    }
  }
  return drop > 0 ? null : out;
}

/** Gives every open loan without a copy one, for data created before copies existed. */
export function attachCopiesToLoans(loans: Loan[], copies: Copy[]): { loans: Loan[]; copies: Copy[] } {
  const outCopies = [...copies];
  const idx = new Map<ID, number[]>();
  outCopies.forEach((c, i) => { if (c.status === "available") (idx.get(c.bookId) ?? idx.set(c.bookId, []).get(c.bookId)!).push(i); });
  const outLoans = loans.map((l) => {
    if (l.returnedAt || l.copyId) return l;
    const list = idx.get(l.bookId);
    const i = list?.shift();
    if (i === undefined) return l;
    outCopies[i] = { ...outCopies[i], status: "on_loan" };
    return { ...l, copyId: outCopies[i].id };
  });
  return { loans: outLoans, copies: outCopies };
}
