"use client";

import { useMemo, useRef, useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, Loader2, TriangleAlert, Upload } from "lucide-react";
import { toast } from "sonner";
import { ResponsiveOverlay } from "@/components/shared/responsive-overlay";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { downloadCsv } from "@/lib/csv";
import { bookRowToInput, bookTemplateCsv, checkColumns, MAX_IMPORT_ROWS, parseCsv, studentRowToInput, studentTemplateCsv } from "@/lib/import";
import { defaultPasswordFromDob, parseStudentNumbers } from "@/lib/makaut";
import { useLibraryStore } from "@/store/useLibraryStore";

type Kind = "students" | "books";
type Row = { index: number; label: string; detail: string; error: string | null; data: Record<string, string> };

const COPY = {
  students: {
    title: "Import students",
    description: "Upload a CSV with each student's roll number, registration number, name and birth date. Their first password is the birth date as DDMMYYYY.",
    template: "students-template.csv",
    chunk: 40,
  },
  books: {
    title: "Import books",
    description: "Upload a CSV of books. Missing copy counts and shelf locations get sensible defaults you can edit later.",
    template: "books-template.csv",
    chunk: 100,
  },
} as const;

export function ImportDialog({ kind, open, onOpenChange }: { kind: Kind; open: boolean; onOpenChange: (o: boolean) => void }) {
  const copy = COPY[kind];
  const books = useLibraryStore((s) => s.books);
  const users = useLibraryStore((s) => s.users);
  const importMembers = useLibraryStore((s) => s.importMembers);
  const importBooks = useLibraryStore((s) => s.importBooks);
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [summary, setSummary] = useState<{ done: number; failed: { label: string; error: string }[] } | null>(null);

  const reset = () => {
    setFileName("");
    setProblem(null);
    setRows([]);
    setProgress(0);
    setSummary(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const onFile = async (file: File) => {
    reset();
    setFileName(file.name);
    const grid = parseCsv(await file.text());
    const t = checkColumns(kind, grid);
    if (t.missing.length) return setProblem(`The file is missing the ${t.missing.map((m) => `"${m}"`).join(", ")} column${t.missing.length > 1 ? "s" : ""}. Download the template to see the layout.`);
    if (t.rows.length === 0) return setProblem("The file has no rows.");
    if (t.rows.length > MAX_IMPORT_ROWS) return setProblem(`Import up to ${MAX_IMPORT_ROWS} rows at a time. This file has ${t.rows.length}.`);

    const seenBooks = books.map((b) => ({ title: b.title, author: b.author, isbn: b.isbn }));
    const seenRolls = new Set(users.map((u) => u.rollNo).filter(Boolean));
    const seenRegs = new Set(users.map((u) => u.regNo).filter(Boolean));
    setRows(
      t.rows.map((r, index): Row => {
        if (kind === "books") {
          const res = bookRowToInput(r, seenBooks);
          if (res.ok) seenBooks.push({ title: res.input.title, author: res.input.author, isbn: res.input.isbn });
          return { index, label: r.title || `Row ${index + 2}`, detail: r.author || "", error: res.ok ? null : res.error, data: r };
        }
        const input = studentRowToInput(r);
        const nums = parseStudentNumbers(input.rollNo, input.regNo);
        let error: string | null = null;
        if (!input.name.trim()) error = "Name is missing.";
        else if (typeof nums === "string") error = nums;
        else if (!defaultPasswordFromDob(input.dob)) error = "Birth date should look like 14/05/2003.";
        else if (seenRolls.has(input.rollNo)) error = "This roll number is already enrolled.";
        else if (seenRegs.has(input.regNo)) error = "This registration number is already enrolled.";
        if (!error) {
          seenRolls.add(input.rollNo);
          seenRegs.add(input.regNo);
        }
        return { index, label: input.name || `Row ${index + 2}`, detail: input.rollNo, error, data: r };
      })
    );
  };

  const good = useMemo(() => rows.filter((r) => !r.error), [rows]);
  const bad = rows.length - good.length;

  const run = async () => {
    setBusy(true);
    setProgress(0);
    let done = 0;
    const failed: { label: string; error: string }[] = rows.filter((r) => r.error).map((r) => ({ label: r.label, error: r.error! }));
    try {
      for (let i = 0; i < good.length; i += copy.chunk) {
        const part = good.slice(i, i + copy.chunk);
        const res =
          kind === "students" ? await importMembers(part.map((p) => studentRowToInput(p.data))) : await importBooks(part.map((p) => p.data));
        if (!res.ok) {
          failed.push(...part.map((p) => ({ label: p.label, error: res.error })));
        } else {
          const d = res.data as { created?: unknown[]; added?: number; failed: { index: number; error: string }[] };
          done += kind === "students" ? (d.created?.length ?? 0) : (d.added ?? 0);
          d.failed.forEach((f) => failed.push({ label: part[f.index]?.label ?? "Row", error: f.error }));
        }
        setProgress(Math.min(100, Math.round(((i + part.length) / good.length) * 100)));
      }
    } finally {
      setBusy(false);
    }
    setSummary({ done, failed });
    toast.success(`${done} ${kind === "students" ? (done === 1 ? "student" : "students") : done === 1 ? "book" : "books"} imported`);
  };

  const close = (o: boolean) => {
    if (busy) return;
    if (!o) reset();
    onOpenChange(o);
  };

  return (
    <ResponsiveOverlay open={open} onOpenChange={close} title={copy.title} description={copy.description} widthClass="max-w-2xl">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {!summary && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => downloadCsv(copy.template, kind === "students" ? studentTemplateCsv() : bookTemplateCsv())}>
              <Download /> Download template
            </Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
              <Upload /> {fileName ? "Choose another file" : "Choose CSV file"}
            </Button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" aria-label="CSV file" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </div>
        )}

        {problem && (
          <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" /> {problem}
          </p>
        )}

        {!fileName && !summary && (
          <div className="flex items-start gap-3 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p>
              {kind === "students"
                ? "Save your Excel sheet as CSV (Comma delimited). Dates can be written 14/05/2003 or 2003-05-14. Branch and semester are worked out from the roll and registration numbers."
                : "Only title is required. Course codes (like ES-CS201) link a book to its paper. Separate several codes with semicolons."}
            </p>
          </div>
        )}

        {rows.length > 0 && !summary && (
          <>
            <p className="text-sm">
              <strong>{good.length}</strong> ready to import{bad > 0 && <> · <strong className="text-destructive">{bad}</strong> will be skipped</>}
            </p>
            <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border text-sm">
              {rows.map((r) => (
                <li key={r.index} className="flex items-start gap-2 px-3 py-2">
                  {r.error ? <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{r.error ?? r.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}

        {busy && <Progress value={progress} aria-label="Import progress" />}

        {summary && (
          <div className="space-y-3 text-sm">
            <p className="flex items-center gap-2 text-base font-semibold">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" /> {summary.done} imported{summary.failed.length > 0 && `, ${summary.failed.length} skipped`}
            </p>
            {kind === "students" && summary.done > 0 && <p className="text-muted-foreground">Each student signs in with their roll number. Their first password is their birth date as DDMMYYYY, and they choose a new one at first sign-in.</p>}
            {summary.failed.length > 0 && (
              <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border">
                {summary.failed.map((f, i) => (
                  <li key={i} className="px-3 py-2">
                    <span className="font-medium">{f.label}</span> <span className="text-muted-foreground">· {f.error}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3">
        {summary ? (
          <Button onClick={() => close(false)}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={() => close(false)} disabled={busy}>Cancel</Button>
            <Button onClick={run} disabled={busy || good.length === 0}>
              {busy ? <Loader2 className="animate-spin" /> : <Upload />} Import {good.length || ""} {kind === "students" ? (good.length === 1 ? "student" : "students") : good.length === 1 ? "book" : "books"}
            </Button>
          </>
        )}
      </div>
    </ResponsiveOverlay>
  );
}
