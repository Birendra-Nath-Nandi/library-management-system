"use client";

import { useCallback, useEffect, useState } from "react";
import { Barcode, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { LabelSheet, type LabelItem } from "@/components/admin/label-sheet";
import { Button } from "@/components/ui/button";
import { ResponsiveOverlay } from "@/components/shared/responsive-overlay";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLibraryActions } from "@/hooks/useLibrary";
import { fetchCopiesOf, type CopyRow } from "@/lib/copies-client";
import { formatDate } from "@/lib/format";
import { MATERIAL_LABELS, type Book } from "@/types/library";

const STATUS_LABEL: Record<CopyRow["status"], string> = { available: "On the shelf", on_loan: "On loan", lost: "Lost", damaged: "Damaged", withdrawn: "Withdrawn" };
const STATUS_VARIANT: Record<CopyRow["status"], "success" | "secondary" | "destructive" | "warning" | "outline"> = {
  available: "success", on_loan: "secondary", lost: "destructive", damaged: "warning", withdrawn: "outline",
};

/** Every physical copy of a title, with its barcode, and stock-taking: mark a copy lost, damaged or found. */
export function CopiesDialog({ book, onClose }: { book: Book | null; onClose: () => void }) {
  const actions = useLibraryActions();
  const [copies, setCopies] = useState<CopyRow[] | null>(null);
  const [error, setError] = useState("");
  const [labels, setLabels] = useState<LabelItem[] | null>(null);
  const bookId = book?.id;

  const load = useCallback(async () => {
    if (!bookId) return;
    try {
      setCopies(await fetchCopiesOf(bookId));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load copies.");
    }
  }, [bookId]);

  useEffect(() => {
    setCopies(null);
    void load();
  }, [load]);

  async function change(c: CopyRow, status: string) {
    const r = await actions.setCopyStatus(c.id, status as Exclude<CopyRow["status"], "on_loan">);
    if (r.ok) toast.success(r.message ?? "Updated");
    else toast.error(r.error);
    void load();
  }

  const counts = (copies ?? []).reduce<Record<string, number>>((m, c) => ({ ...m, [c.status]: (m[c.status] ?? 0) + 1 }), {});

  return (
    <ResponsiveOverlay open={!!book} onOpenChange={(o) => !o && onClose()} title="Copies" description={book ? `${book.title} · ${MATERIAL_LABELS[book.material]}` : undefined} widthClass="max-w-2xl">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {!copies && !error && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading copies
          </p>
        )}
        {copies && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                {copies.length} {copies.length === 1 ? "copy" : "copies"}
                {Object.entries(counts).map(([k, n]) => ` · ${n} ${STATUS_LABEL[k as CopyRow["status"]].toLowerCase()}`)}
              </p>
              {copies.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => setLabels(copies.slice(0, 60).map((c) => ({ barcode: c.barcode, title: book!.title })))}>
                  <Printer /> Print labels
                </Button>
              )}
            </div>
            {copies.length > 60 && <p className="text-xs text-muted-foreground">Labels print for the first 60 copies at a time.</p>}
            <ul className="divide-y rounded-lg border">
              {copies.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 text-sm">
                  <span className="flex items-center gap-2 font-mono text-[0.8rem]">
                    <Barcode className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> {c.barcode}
                  </span>
                  <Badge variant={STATUS_VARIANT[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                    {c.status === "on_loan" && c.borrowerName ? `${c.borrowerName}, due ${formatDate(c.dueAt!)}` : `Added ${formatDate(c.acquiredAt)}`}
                  </span>
                  {c.status !== "on_loan" && (
                    <Select value={c.status} onValueChange={(v) => change(c, v)}>
                      <SelectTrigger className="h-8 w-36" aria-label={`Status of copy ${c.barcode}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="available">On the shelf</SelectItem>
                        <SelectItem value="lost">Lost</SelectItem>
                        <SelectItem value="damaged">Damaged</SelectItem>
                        <SelectItem value="withdrawn">Withdrawn</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <LabelSheet labels={labels} onClose={() => setLabels(null)} />
    </ResponsiveOverlay>
  );
}
