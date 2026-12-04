import type { CopyRow } from "@/app/api/copies/route";

export type { CopyRow };

async function get(query: string): Promise<CopyRow[]> {
  const res = await fetch(`/api/copies?${query}`, { cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as { copies?: CopyRow[]; error?: string };
  if (!res.ok) throw new Error(body.error ?? "Couldn't load copies.");
  return body.copies ?? [];
}

export const fetchCopiesOf = (bookId: string) => get(`bookId=${encodeURIComponent(bookId)}`);
export const fetchCopyByBarcode = async (barcode: string) => (await get(`barcode=${encodeURIComponent(barcode)}`))[0] ?? null;
