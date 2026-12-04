/**
 * lib/import.ts
 * CSV import for students and books: parsing, column names, and row-by-row checks.
 * The same checks run in the browser (for the preview) and on the server (before anything is saved).
 */
import { COURSES } from "@/lib/academics";
import { bookFormSchema, normalizeIsbn } from "@/lib/schemas";
import { coverUrlForIsbn } from "@/lib/isbn";
import { toCsv } from "@/lib/csv";
import { guessGender, parseGender } from "@/lib/names";
import { MATERIALS, SUBJECTS, type BookInput, type Genre, type Material, type NewMemberInput, type Subject } from "@/types/library";

export const MAX_IMPORT_ROWS = 600;

/** Reads CSV text (quotes, commas and line breaks inside quotes, a leading byte-order mark). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const key = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Turns CSV rows into objects keyed by a canonical column name, using the aliases given. */
export function tableFromCsv(rows: string[][], aliases: Record<string, string[]>): { rows: Record<string, string>[]; missing: string[]; extra: string[] } {
  const [head = [], ...body] = rows;
  const canon = new Map<string, string>();
  for (const [name, list] of Object.entries(aliases)) for (const a of [name, ...list]) canon.set(key(a), name);
  const cols = head.map((h) => canon.get(key(h)) ?? null);
  const missing = Object.keys(aliases).filter((n) => !cols.includes(n));
  const extra = head.filter((_, i) => !cols[i]);
  return {
    rows: body.map((r) => Object.fromEntries(cols.map((c, i) => [c, (r[i] ?? "").trim()]).filter(([c]) => c) as [string, string][])),
    missing,
    extra,
  };
}

/* ------------------------------ students ------------------------------ */

export const STUDENT_COLUMNS = {
  roll_number: ["roll", "roll_no", "university_roll_number", "university_roll_no"],
  registration_number: ["reg_no", "registration_no", "registration", "reg"],
  name: ["student_name", "full_name"],
  date_of_birth: ["dob", "birth_date", "birthdate"],
  phone: ["mobile", "phone_number"],
  email: ["email_address"],
  semester: ["sem", "current_semester"],
  gender: ["sex"],
} as const;
const STUDENT_REQUIRED = ["roll_number", "registration_number", "name", "date_of_birth"];

export function studentRowToInput(r: Record<string, string>): NewMemberInput {
  const sem = Number(r.semester);
  return {
    name: r.name ?? "",
    email: r.email ?? "",
    phone: r.phone ?? "",
    tier: "Student",
    department: null,
    semester: Number.isInteger(sem) && sem >= 1 && sem <= 8 ? sem : null,
    rollNo: r.roll_number ?? "",
    regNo: r.registration_number ?? "",
    dob: r.date_of_birth ?? "",
    gender: parseGender(r.gender) ?? guessGender(r.name ?? ""),
    annualReadingGoal: 12,
  };
}

export const studentTemplateCsv = () =>
  toCsv(
    ["roll_number", "registration_number", "name", "date_of_birth", "gender", "phone", "email", "semester"],
    [["15800123028", "231580110029", "Sample Student", "14/05/2003", "male", "", "", ""]]
  );

/* ------------------------------- books -------------------------------- */

export const BOOK_COLUMNS = {
  title: ["book_title"],
  author: ["authors", "author_s"],
  publisher: [],
  year: ["publication_year", "edition_year"],
  isbn: ["isbn13", "isbn_13"],
  copies: ["total_copies", "count", "quantity"],
  courses: ["course_codes", "course", "paper_codes"],
  aisle: ["shelf_aisle", "rack"],
  shelf: ["shelf_no", "shelf_number"],
  section: ["shelf_section"],
  material: ["type", "item_type", "collection"],
  subject: ["subject_area"],
} as const;
const BOOK_REQUIRED = ["title"];

export const bookTemplateCsv = () =>
  toCsv(
    ["title", "author", "publisher", "year", "isbn", "copies", "courses", "aisle", "shelf", "section", "material", "subject"],
    [["Programming in ANSI C", "E. Balaguruswamy", "Tata McGraw-Hill", "", "", "4", "ES-CS201", "T-ES", "2", "Engineering Science", "text", "Computer Science Engineering"]]
  );

export type BookRowResult = { ok: true; input: BookInput } | { ok: false; error: string };

const sameBook = (a: { title: string; author: string }, b: { title: string; author: string }) => {
  const n = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const sur = (s: string) => n(s.split(/,|&|\band\b/i)[0]).split(" ").pop();
  return n(a.title) === n(b.title) && sur(a.author) === sur(b.author);
};

/** Checks one CSV row against the catalogue so far. `existing` includes books added earlier in the same import. */
export function bookRowToInput(r: Record<string, string>, existing: { title: string; author: string; isbn: string }[]): BookRowResult {
  const codes = (r.courses ?? "").split(/[;,|/]/).map((c) => c.trim()).filter(Boolean);
  const unknown = codes.filter((c) => !COURSES.some((x) => x.code === c));
  if (unknown.length) return { ok: false, error: `Unknown course code ${unknown.join(", ")}.` };
  const year = r.year ? Number(/\d{4}/.exec(r.year)?.[0] ?? NaN) : 0;
  const copies = r.copies ? Number(r.copies) : 2;
  const isbn = normalizeIsbn(r.isbn ?? "");
  const matRaw = (r.material ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const material = (MATERIALS as readonly string[]).includes(matRaw) ? (matRaw as Material) : matRaw === "" ? "text" : null;
  if (!material) return { ok: false, error: `Unknown type "${r.material}". Use ${MATERIALS.join(", ")}.` };
  const subject = SUBJECTS.find((x) => x.toLowerCase() === (r.subject ?? "").trim().toLowerCase()) ?? ("Miscellaneous" as Subject);
  const input: BookInput = {
    isbn,
    title: (r.title ?? "").trim(),
    author: (r.author ?? "").trim() || "Author not listed",
    genre: "Textbook" as Genre,
    courseCodes: codes,
    publisher: r.publisher ?? "",
    publicationYear: Number.isFinite(year) ? year : 0,
    synopsis: "",
    pages: 0,
    language: "English",
    material,
    subject,
    coverUrl: isbn ? coverUrlForIsbn(isbn) : "",
    totalCopies: copies,
    availableCopies: copies,
    shelfLocation: { aisle: r.aisle || "T-GEN", shelf: Number(r.shelf) || 1, section: r.section || "General" },
  };
  const parsed = bookFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid row." };
  if (isbn && existing.some((b) => b.isbn === isbn)) return { ok: false, error: "A book with this ISBN is already in the catalogue." };
  if (existing.some((b) => sameBook(b, input))) return { ok: false, error: "Already in the catalogue." };
  return { ok: true, input };
}

export function checkColumns(kind: "students" | "books", rows: string[][]) {
  const aliases = (kind === "students" ? STUDENT_COLUMNS : BOOK_COLUMNS) as unknown as Record<string, string[]>;
  const t = tableFromCsv(rows, aliases);
  const required = kind === "students" ? STUDENT_REQUIRED : BOOK_REQUIRED;
  return { ...t, missing: t.missing.filter((m) => required.includes(m)) };
}
