/**
 * server/isbn-lookup.ts
 * Looks a book up by ISBN in Open Library and Google Books (both free, no key needed) and merges what they know.
 * Nothing is invented: a field the sources don't have is left out, and an unknown ISBN is reported as not found.
 */
import { coverUrlForIsbn, type FoundMetadata, type IsbnLookupResult } from "@/lib/isbn";
import type { Genre } from "@/types/library";

type Fetch = typeof fetch;
const TIMEOUT_MS = 8000;
const ATTEMPTS = 3;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Free book services are occasionally slow or rate-limited, so a single failed request says little.
 * Each request is tried up to three times (timeouts, network errors, 429 and 5xx are retried).
 * Returns the parsed JSON, or null when the service never answered properly. A 404 counts as an answer: "not there".
 */
async function getJson(url: string, doFetch: Fetch): Promise<{ data: unknown; reached: boolean }> {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await doFetch(url, { signal: ctl.signal, headers: { Accept: "application/json", "User-Agent": "MIT-Library-LMS/1.0 (college project)" }, cache: "no-store" });
      if (res.ok) return { data: await res.json(), reached: true };
      if (res.status === 404) return { data: null, reached: true };
      // 429 / 5xx / anything else: fall through and retry
    } catch {
      /* timeout or network error: retry */
    } finally {
      clearTimeout(timer);
    }
    if (attempt < ATTEMPTS) await sleep(400 * attempt);
  }
  return { data: null, reached: false };
}

/** Looked-up ISBNs are remembered for a while so repeat clicks are instant and don't hit rate limits */
const cache = new Map<string, { at: number; value: IsbnLookupResult }>();
const CACHE_MS = 10 * 60 * 1000;

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : undefined);
const year = (v: unknown): number | undefined => {
  const m = typeof v === "string" ? v.match(/\b(1[5-9]\d\d|20\d\d)\b/) : null;
  return m ? Number(m[1]) : undefined;
};
const names = (v: unknown): string | undefined => {
  if (!Array.isArray(v)) return undefined;
  const out = v.map((x) => (typeof x === "string" ? x : str((x as { name?: unknown })?.name))).filter(Boolean);
  return out.length ? out.join(", ") : undefined;
};

const LANGUAGES: Record<string, string> = { en: "English", hi: "Hindi", bn: "Bengali", ta: "Tamil", te: "Telugu", mr: "Marathi", gu: "Gujarati", fr: "French", de: "German", es: "Spanish", ja: "Japanese", zh: "Chinese", ru: "Russian", ar: "Arabic" };

const GENRE_RULES: [RegExp, Genre][] = [
  [/fantasy/, "Fantasy"],
  [/science fiction|sci-fi/, "Science Fiction"],
  [/mystery|thriller|detective|crime/, "Mystery & Thriller"],
  [/romance/, "Romance"],
  [/biograph|memoir|autobiograph/, "Biography"],
  [/self-help|self help|personal development|habits/, "Self-Help"],
  [/history|historical/, "History"],
  [/computer|programming|software|algorithm|information technology/, "Technology"],
  [/textbook|engineering|mathematic|calculus|physics|chemistry|electronic|electrical|mechanical|civil/, "Textbook"],
  [/science|cosmology|biology|astronomy/, "Science"],
  [/classic|literature/, "Classic"],
  [/fiction|novel/, "Fiction"],
  [/reference|dictionary|encyclop/, "Reference"],
];

export function guessGenre(subjects: string[]): Genre | undefined {
  const text = subjects.join(" | ").toLowerCase();
  for (const [re, genre] of GENRE_RULES) if (re.test(text)) return genre;
  return undefined;
}

export async function fetchBookByIsbn(isbn: string, doFetch: Fetch = fetch): Promise<IsbnLookupResult> {
  const hit = doFetch === fetch ? cache.get(isbn) : undefined;
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const value = await lookup(isbn, doFetch);
  if (value.ok && doFetch === fetch) cache.set(isbn, { at: Date.now(), value });
  return value;
}

async function lookup(isbn: string, doFetch: Fetch): Promise<IsbnLookupResult> {
  const [olRes, gbRes] = await Promise.all([
    getJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`, doFetch),
    getJson(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=1`, doFetch),
  ]);
  const ol = olRes.data;
  const gb = gbRes.data;

  const olBook = (ol as Record<string, Record<string, unknown>> | null)?.[`ISBN:${isbn}`];
  const gbInfo = ((gb as { items?: { volumeInfo?: Record<string, unknown> }[] } | null)?.items?.[0]?.volumeInfo) ?? undefined;

  if (!olBook && !gbInfo) {
    if (!olRes.reached && !gbRes.reached) return { ok: false, error: "Couldn't reach the book databases. Check the server's internet connection, or fill the details in by hand." };
    if (!olRes.reached || !gbRes.reached) return { ok: false, error: "Not found, but one of the book databases didn't respond. Try Look up again in a moment." };
    return { ok: false, error: "No book found for that ISBN. Check the number, or fill the details in by hand." };
  }

  const subjects = [
    ...(Array.isArray(olBook?.subjects) ? (olBook!.subjects as { name?: string }[]).map((s) => s?.name ?? "") : []),
    ...(Array.isArray(gbInfo?.categories) ? (gbInfo!.categories as string[]) : []),
  ];
  const lang = str(gbInfo?.language);
  const synopsis = str(gbInfo?.description)?.replace(/<[^>]+>/g, "").slice(0, 1500);

  const found: Partial<FoundMetadata> = {
    title: str(olBook?.title) ?? str(gbInfo?.title),
    author: names(olBook?.authors) ?? names(gbInfo?.authors),
    publisher: names(olBook?.publishers) ?? str(gbInfo?.publisher),
    publicationYear: year(olBook?.publish_date) ?? year(gbInfo?.publishedDate),
    pages: num(olBook?.number_of_pages) ?? num(gbInfo?.pageCount),
    synopsis,
    genre: guessGenre(subjects),
    language: lang ? LANGUAGES[lang.slice(0, 2)] : undefined,
  };
  if (!found.title) return { ok: false, error: "That ISBN was found, but without a title. Fill the details in by hand." };

  const metadata = Object.fromEntries(Object.entries(found).filter(([, v]) => v !== undefined)) as FoundMetadata;
  const cover = (olBook?.cover as { large?: string; medium?: string } | undefined)?.large ?? (olBook?.cover as { medium?: string } | undefined)?.medium;
  return {
    ok: true,
    metadata,
    coverUrl: cover ?? (olBook ? coverUrlForIsbn(isbn) : null),
    source: olBook && gbInfo ? "Open Library and Google Books" : olBook ? "Open Library" : "Google Books",
  };
}
