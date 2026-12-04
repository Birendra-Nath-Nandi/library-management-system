import { getCourse } from "@/lib/academics";
import type { Book, BookWithMeta, CatalogFilters, Reservation, Review } from "@/types/library";

export function withMeta(books: Book[], reviews: Review[], reservations: Reservation[]): BookWithMeta[] {
  const rating = new Map<string, { sum: number; n: number }>();
  for (const r of reviews) {
    const t = rating.get(r.bookId) ?? { sum: 0, n: 0 };
    t.sum += r.rating;
    t.n++;
    rating.set(r.bookId, t);
  }
  const held = new Map<string, number>();
  for (const r of reservations) if (r.status === "ready") held.set(r.bookId, (held.get(r.bookId) ?? 0) + 1);
  return books.map((b) => {
    const t = rating.get(b.id);
    const average = t ? Math.round((t.sum / t.n) * 10) / 10 : 0;
    return { ...b, ratingAverage: average, reviewCount: t?.n ?? 0, freeCopies: Math.max(0, b.availableCopies - (held.get(b.id) ?? 0)) };
  });
}

/** Relevance score for the search box: title > author > ISBN, prefix beats substring. */
function relevance(book: Book, q: string): number {
  const title = book.title.toLowerCase();
  const author = book.author.toLowerCase();
  let score = 0;
  if (title === q) score += 100;
  else if (title.startsWith(q)) score += 60;
  else if (title.includes(q)) score += 40;
  if (author.startsWith(q)) score += 30;
  else if (author.includes(q)) score += 20;
  if (book.isbn.includes(q.replace(/[\s-]/g, ""))) score += 25;
  return score;
}

const HAY = new WeakMap<Book, string>();
export function searchText(b: Book): string {
  let h = HAY.get(b);
  if (h === undefined) {
    h = `${b.title} ${b.author} ${b.isbn} ${b.courseCodes.map((c) => `${c} ${getCourse(c)?.title ?? ""}`).join(" ")}`.toLowerCase();
    HAY.set(b, h);
  }
  return h;
}

export function queryCatalog(books: BookWithMeta[], f: CatalogFilters): BookWithMeta[] {
  const q = f.query.trim().toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);

  const filtered = books.filter((b) => {
    if (tokens.length) {
      const hay = searchText(b);
      if (!tokens.every((t) => hay.includes(t.replace(/-/g, "")) || hay.includes(t))) return false;
    }
    if (f.collection === "course" && b.courseCodes.length === 0) return false;
    if (f.collection === "general" && b.courseCodes.length > 0) return false;
    if (f.department || f.semester !== null || f.courseCode) {
      const courses = b.courseCodes.map(getCourse).filter((x) => !!x);
      const match = courses.some(
        (x) =>
          (!f.department || x!.departments.includes(f.department)) &&
          (f.semester === null || x!.semester === f.semester) &&
          (!f.courseCode || x!.code === f.courseCode)
      );
      if (!match) return false;
    }
    if (f.material !== "all" && b.material !== f.material) return false;
    if (f.subject !== "all" && b.subject !== f.subject) return false;
    if (f.genres.length && !f.genres.includes(b.genre)) return false;
    if (f.availability === "available" && b.freeCopies <= 0) return false;
    if (f.availability === "unavailable" && b.freeCopies > 0) return false;
    if (f.yearFrom !== null && b.publicationYear < f.yearFrom) return false;
    if (f.yearTo !== null && b.publicationYear > f.yearTo) return false;
    if (f.minRating > 0 && b.ratingAverage < f.minRating) return false;
    return true;
  });

  const sorted = [...filtered];
  switch (f.sort) {
    case "title-asc":
      sorted.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case "title-desc":
      sorted.sort((a, b) => b.title.localeCompare(a.title));
      break;
    case "author-asc":
      sorted.sort((a, b) => a.author.localeCompare(b.author));
      break;
    case "year-desc":
      sorted.sort((a, b) => b.publicationYear - a.publicationYear);
      break;
    case "year-asc":
      sorted.sort((a, b) => a.publicationYear - b.publicationYear);
      break;
    case "rating-desc":
      sorted.sort((a, b) => b.ratingAverage - a.ratingAverage || b.reviewCount - a.reviewCount);
      break;
    case "availability-desc":
      sorted.sort((a, b) => b.freeCopies - a.freeCopies || a.title.localeCompare(b.title));
      break;
    case "relevance":
    default:
      if (q) sorted.sort((a, b) => relevance(b, q) - relevance(a, q) || a.title.localeCompare(b.title));
      else sorted.sort((a, b) => a.title.localeCompare(b.title));
  }
  return sorted;
}
