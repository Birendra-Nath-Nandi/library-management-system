import type { Book } from "@/types/library";

function escapeCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  // Neutralise spreadsheet formula injection, then quote if needed
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((row) => row.map(escapeCell).join(",")).join("\r\n");
}

export function booksToCsv(books: Book[]): string {
  return toCsv(
    [
      "ISBN",
      "Title",
      "Author",
      "Genre",
      "Courses",
      "Publisher",
      "Year",
      "Pages",
      "Language",
      "Total Copies",
      "Available Copies",
      "Aisle",
      "Shelf",
      "Section",
    ],
    books.map((b) => [
      b.isbn,
      b.title,
      b.author,
      b.genre,
      b.courseCodes.join("; "),
      b.publisher,
      b.publicationYear,
      b.pages,
      b.language,
      b.totalCopies,
      b.availableCopies,
      b.shelfLocation.aisle,
      b.shelfLocation.shelf,
      b.shelfLocation.section,
    ])
  );
}

/** Browser-only: triggers a file download. UTF-8 BOM keeps Excel happy with accented names. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
