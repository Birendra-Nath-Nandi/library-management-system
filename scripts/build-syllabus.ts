/**
 * scripts/build-syllabus.ts
 * Reads the syllabus workbooks in data/sheets/*.xlsx (one "All Learning Resources" sheet each, 9 columns)
 * and writes data/syllabus.json: the list of courses and the books that can be issued from the library.
 *
 *   npm run syllabus
 *
 * Drop a new workbook (for example the Civil Engineering one) into data/sheets/ and run it again.
 * Books are merged across sheets by title + first author, so one book used by several courses is one record.
 * Web links, online resources and vendor manuals are skipped because they cannot be borrowed.
 */
import readXlsxFile from "read-excel-file/node";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BRANCHES = ["CSE", "ECE", "ME", "CE", "EE"] as const;
const ORDINALS: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8 };
const NOT_PHYSICAL = /\bnptel\b|\bweb-?books?\b|https?:|www\.|software theory and user manuals|\bvarious\b|\bvendors?\b|\bonline\b|\be-?books?\b/i;

interface CourseOut { code: string; title: string; category: string; semester: number; departments: string[] }
interface BookOut { title: string; author: string; publisher: string; year: number | null; courseCodes: string[] }

const cell = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());
const blankish = (s: string) => !s || s === "-" || /^not specified/i.test(s);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** "First (Group-A: CSE, ME, CE)" -> { semester: 1, departments: [CSE, ME, CE] } */
function parseSemester(text: string): { semester: number; departments: string[] } | null {
  const word = text.trim().split(/[\s(]/)[0].toLowerCase();
  const semester = ORDINALS[word];
  if (!semester) return null;
  const paren = text.slice(text.indexOf("(") + 1);
  const departments = /all\s*5|all branches/i.test(paren) ? [...BRANCHES] : BRANCHES.filter((b) => new RegExp(`\\b${b}\\b`).test(paren));
  return departments.length ? { semester, departments: [...departments] } : null;
}

const firstSurname = (authors: string) => {
  const first = authors.split(/,|&|\band\b/i)[0].trim();
  return norm(first).split(" ").pop() ?? "";
};

async function main() {
  const dir = join(process.cwd(), "data", "sheets");
  const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".xlsx") && !f.startsWith("~$")).sort();
  const courses = new Map<string, CourseOut>();
  const books = new Map<string, BookOut>();
  const skipped: { file: string; row: number; reason: string; title: string }[] = [];
  let rows = 0;

  for (const file of files) {
    const sheets = (await readXlsxFile(join(dir, file))) as unknown as { sheet: string; data: unknown[][] }[];
    const ws = sheets.find((x) => x.sheet === "All Learning Resources") ?? sheets[0];
    ws.data.forEach((row, index) => {
      const n = index + 1;
      if (n === 1) return;
      const v = (i: number) => cell(row[i - 1]);
      const [codeText, category, courseTitle, semText, , rawTitle, authors, publisherRaw, edition] = [v(1), v(2), v(3), v(4), v(5), v(6), v(7), v(8), v(9)];
      // A web address pasted into a title ("... (http://...)") is dropped; the book itself is still borrowable
      const title = rawTitle.replace(/\s*\(\s*https?:[^)]*\)/gi, "").trim();
      if (!codeText || !title) return;
      rows++;
      if (NOT_PHYSICAL.test(`${title} ${authors}`) || /https?:|\bnptel\b|\bvarious\b/i.test(publisherRaw)) {
        skipped.push({ file, row: n, reason: "not a physical book", title });
        return;
      }
      const codes = codeText.split("/").map((c) => c.trim());
      const sems = semText.split(" / ").map((s) => s.trim());
      const offered = codes.map((code, i) => ({ code, sem: parseSemester(sems.length === codes.length ? sems[i] : sems[0]) }));
      if (offered.some((o) => !o.sem)) {
        skipped.push({ file, row: n, reason: `unreadable semester/branch: ${semText}`, title });
        return;
      }
      for (const o of offered) {
        const prev = courses.get(o.code);
        if (prev) prev.departments = [...new Set([...prev.departments, ...o.sem!.departments])];
        else courses.set(o.code, { code: o.code, title: courseTitle, category, semester: o.sem!.semester, departments: o.sem!.departments });
      }
      const publisher = blankish(publisherRaw) ? "" : publisherRaw;
      const year = /(19|20)\d{2}/.exec(edition)?.[0];
      const key = `${norm(title)}|${firstSurname(authors)}`;
      const book = books.get(key);
      if (book) {
        book.courseCodes = [...new Set([...book.courseCodes, ...codes])];
        if (!book.publisher && publisher) book.publisher = publisher;
        if (!book.year && year) book.year = Number(year);
      } else {
        books.set(key, { title, author: blankish(authors) ? "" : authors, publisher, year: year ? Number(year) : null, courseCodes: [...new Set(codes)] });
      }
    });
  }

  const out = {
    sources: files,
    courses: [...courses.values()].sort((a, b) => a.semester - b.semester || a.code.localeCompare(b.code)),
    books: [...books.values()].sort((a, b) => a.title.localeCompare(b.title)),
  };
  // Courses that ended up with no borrowable books are dropped from the catalogue
  const used = new Set(out.books.flatMap((b) => b.courseCodes));
  out.courses = out.courses.filter((c) => used.has(c.code));
  writeFileSync(join(process.cwd(), "data", "syllabus.json"), JSON.stringify(out, null, 1));
  console.log(`${files.length} workbook(s), ${rows} rows -> ${out.courses.length} courses, ${out.books.length} books`);
  for (const s of skipped) console.log(`  skipped ${s.file.slice(0, 14)} row ${s.row}: ${s.title} (${s.reason})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
