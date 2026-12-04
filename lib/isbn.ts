/**
 * lib/isbn.ts
 * ISBN helpers shared by the browser and the server, and the browser's side of the lookup.
 * The lookup itself runs on the server (server/isbn-lookup.ts) and asks Open Library and Google Books.
 */
import { ISBN_REGEX, normalizeIsbn } from "@/lib/schemas";
import type { Book } from "@/types/library";

export type BookMetadata = Pick<
  Book,
  "title" | "author" | "genre" | "publisher" | "publicationYear" | "synopsis" | "pages" | "language"
>;

/** Only what the sources actually knew. Anything missing stays as the librarian typed it. */
export type FoundMetadata = Partial<BookMetadata> & { title: string };

export type IsbnLookupResult =
  | { ok: true; metadata: FoundMetadata; coverUrl: string | null; source: string }
  | { ok: false; error: string };

/** True when the check digit is right, which catches most typos before any network call. */
export function isValidIsbn(raw: string): boolean {
  const isbn = normalizeIsbn(raw);
  if (!ISBN_REGEX.test(isbn)) return false;
  if (isbn.length === 13) {
    const sum = isbn.split("").reduce((s, c, i) => s + Number(c) * (i % 2 === 0 ? 1 : 3), 0);
    return sum % 10 === 0;
  }
  const sum = isbn.split("").reduce((s, c, i) => s + (c === "X" ? 10 : Number(c)) * (10 - i), 0);
  return sum % 11 === 0;
}

export function coverUrlForIsbn(isbn: string): string {
  return `https://covers.openlibrary.org/b/isbn/${normalizeIsbn(isbn)}-L.jpg?default=false`;
}

export async function lookupIsbn(rawIsbn: string): Promise<IsbnLookupResult> {
  const isbn = normalizeIsbn(rawIsbn);
  if (!ISBN_REGEX.test(isbn)) return { ok: false, error: "Enter a valid ISBN-10 or ISBN-13 first." };
  if (!isValidIsbn(isbn)) return { ok: false, error: "That ISBN's check digit doesn't match. Check for a typo." };
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(`/api/isbn?isbn=${isbn}`, { credentials: "same-origin" });
      return (await res.json()) as IsbnLookupResult;
    } catch {
      if (attempt === 2) break;
    }
  }
  return { ok: false, error: "Can't reach the server. Check your connection and try again." };
}
