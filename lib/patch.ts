/**
 * lib/patch.ts
 * Small change-sets between two copies of the library. After an action the server sends only what changed,
 * and the browser applies it to what it already holds.
 */
import type { LibraryData, LibrarySettings } from "@/types/library";

export const PATCH_TABLES = ["users", "books", "loans", "reservations", "fines", "reviews", "wishlist", "notifications", "activity"] as const;
export type PatchTable = (typeof PATCH_TABLES)[number];

export interface TablePatch {
  upsert: unknown[];
  remove: string[];
}
export type Patch = Partial<Record<PatchTable, TablePatch>> & { settings?: LibrarySettings };

const keyOf = (table: PatchTable, row: Record<string, unknown>): string =>
  table === "wishlist" ? `${row.userId}|${row.bookId}` : String(row.id);

/** New rows go on the end for these tables and on the front for the rest (newest first). */
const APPEND: PatchTable[] = ["users", "reservations"];

export function diffData(before: LibraryData, after: LibraryData): Patch {
  const patch: Patch = {};
  for (const table of PATCH_TABLES) {
    const a = before[table] as unknown as Record<string, unknown>[];
    const b = after[table] as unknown as Record<string, unknown>[];
    if (a === b) continue;
    const prev = new Map(a.map((r) => [keyOf(table, r), r]));
    const upsert: unknown[] = [];
    const seen = new Set<string>();
    for (const row of b) {
      const k = keyOf(table, row);
      seen.add(k);
      const old = prev.get(k);
      if (old === row) continue;
      if (old && JSON.stringify(old) === JSON.stringify(row)) continue;
      upsert.push(row);
    }
    const remove = [...prev.keys()].filter((k) => !seen.has(k));
    if (upsert.length || remove.length) patch[table] = { upsert, remove };
  }
  if (JSON.stringify(before.settings) !== JSON.stringify(after.settings)) patch.settings = after.settings;
  return patch;
}

export function applyPatch<T extends Partial<LibraryData>>(state: T, patch: Patch): Partial<LibraryData> {
  const out: Partial<LibraryData> = {};
  for (const table of PATCH_TABLES) {
    const tp = patch[table];
    if (!tp) continue;
    const rows = (state[table] ?? []) as unknown as Record<string, unknown>[];
    const gone = new Set(tp.remove);
    const incoming = new Map(tp.upsert.map((r) => [keyOf(table, r as Record<string, unknown>), r as Record<string, unknown>]));
    const used = new Set<string>();
    const next: Record<string, unknown>[] = [];
    for (const row of rows) {
      const k = keyOf(table, row);
      if (gone.has(k)) continue;
      const repl = incoming.get(k);
      if (repl) used.add(k);
      next.push(repl ?? row);
    }
    const fresh = tp.upsert.filter((r) => !used.has(keyOf(table, r as Record<string, unknown>))) as Record<string, unknown>[];
    (out as Record<string, unknown>)[table] = APPEND.includes(table) ? [...next, ...fresh] : [...fresh, ...next];
  }
  if (patch.settings) out.settings = patch.settings;
  return out;
}
