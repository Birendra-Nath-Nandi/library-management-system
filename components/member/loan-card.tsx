"use client";

import { useState } from "react";
import { AlertTriangle, CornerDownLeft, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { BookCover } from "@/components/shared/book-cover";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useLibraryActions, useSettings, type ActiveLoanView } from "@/hooks/useLibrary";
import { dueLabel, formatDate, formatMoney, plural } from "@/lib/format";
import { cn } from "@/lib/utils";

function barColor(v: ActiveLoanView): string {
  if (v.status === "overdue") return "bg-destructive";
  if (v.daysLeft <= 3) return "bg-amber-500";
  return "bg-emerald-500";
}

export function LoanCard({ view, onOpenBook }: { view: ActiveLoanView; onOpenBook: (bookId: string) => void }) {
  const actions = useLibraryActions();
  const { settings } = useSettings();
  const [confirmReturn, setConfirmReturn] = useState(false);
  const { loan, book, status, progress, daysLeft, daysOverdue, accruingFine, renewal } = view;
  const reasonId = `renew-reason-${loan.id}`;

  async function renew() {
    const r = await actions.renewLoan(loan.id);
    if (r.ok) toast.success(r.message ?? "Renewed");
    else toast.error(r.error);
  }

  async function requestReturn() {
    const r = await actions.requestReturn(loan.id);
    if (r.ok) toast.success(r.message ?? "Return requested");
    else toast.error(r.error);
  }

  return (
    <article className="flex gap-4 rounded-xl border bg-card p-4" aria-label={book.title}>
      <button
        type="button"
        onClick={() => onOpenBook(book.id)}
        className="w-20 shrink-0 self-start rounded-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-24"
        aria-label={`Open details for ${book.title}`}
      >
        <BookCover book={book} />
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <div className="min-w-0">
            <h3 className="line-clamp-2 font-display text-lg font-semibold leading-snug">{book.title}</h3>
            <p className="truncate text-sm text-muted-foreground">{book.author.split(",")[0]}</p>
          </div>
          <Badge variant={status === "overdue" ? "destructive" : daysLeft <= 3 ? "warning" : "success"}>{dueLabel(daysLeft)}</Badge>
        </div>

        <div className="mt-3">
          <Progress
            value={progress}
            indicatorClassName={barColor(view)}
            aria-label={`Loan period used for ${book.title}`}
            className="h-2 bg-muted"
          />
          <div className="mt-1.5 flex justify-between text-xs text-muted-foreground">
            <span>Borrowed {formatDate(loan.issuedAt)}</span>
            <span>Due {formatDate(loan.dueAt)}</span>
          </div>
        </div>

        {status === "overdue" && (
          <p role="alert" className="mt-3 flex items-start gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {plural(daysOverdue, "day")} late. {accruingFine > 0 ? `${formatMoney(accruingFine)} so far at ${formatMoney(settings.dailyLateFee)} a day.` : ""}
            </span>
          </p>
        )}

        <p className="mt-3 text-xs text-muted-foreground">
          Renewed {loan.renewalCount} of {settings.maxRenewals} times
        </p>

        {loan.returnRequestedAt ? (
          <p className="mt-3 flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm">
            <CornerDownLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            Return requested. Hand the book to the librarian at the desk to finish.
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={renew} disabled={!renewal.allowed} aria-describedby={!renewal.allowed ? reasonId : undefined}>
              <RefreshCw /> Renew
            </Button>
            <Button size="sm" variant="outline" onClick={() => setConfirmReturn(true)}>
              <CornerDownLeft /> Initiate return
            </Button>
          </div>
        )}
        {!loan.returnRequestedAt && !renewal.allowed && (
          <p id={reasonId} className={cn("mt-2 text-xs", status === "overdue" ? "text-destructive" : "text-muted-foreground")}>
            {renewal.reason}
          </p>
        )}
      </div>

      <ConfirmDialog
        open={confirmReturn}
        onOpenChange={setConfirmReturn}
        title={`Return "${book.title}"?`}
        description="This tells the library you are bringing the book back. A librarian completes the return at the desk, and any late fee is added then."
        confirmLabel="Initiate return"
        cancelLabel="Not yet"
        onConfirm={requestReturn}
      />
    </article>
  );
}
