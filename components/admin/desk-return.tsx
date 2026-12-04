"use client";

import { useMemo, useState } from "react";
import { createColumnHelper } from "@tanstack/react-table";
import { CornerDownLeft, Search, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { memberLine } from "@/components/admin/pickers";
import { BookCover } from "@/components/shared/book-cover";
import { EmptyState } from "@/components/shared/empty-state";
import { ResponsiveTable } from "@/components/shared/responsive-table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDesk, type DeskLoan } from "@/hooks/useAdmin";
import { useAuth, useLibraryActions } from "@/hooks/useLibrary";
import { ReceiptDialog, type ReceiptData } from "@/components/admin/fine-receipt";
import { fetchCopyByBarcode } from "@/lib/copies-client";
import { ShowMore, usePaged } from "@/components/shared/show-more";
import { dueLabel, formatDate, formatMoney, plural } from "@/lib/format";
import { daysUntilDue } from "@/lib/rules";
import type { Fine } from "@/types/library";

const col = createColumnHelper<DeskLoan>();

function StatusBadges({ l }: { l: DeskLoan }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <Badge variant={l.status === "overdue" ? "destructive" : daysUntilDue(l.loan) <= 3 ? "warning" : "secondary"}>{dueLabel(daysUntilDue(l.loan))}</Badge>
      {l.loan.returnRequestedAt && <Badge variant="outline">Member asked to return</Badge>}
    </div>
  );
}

export function DeskReturn() {
  const actions = useLibraryActions();
  const { activeLoans } = useDesk();
  const [q, setQ] = useState("");
  const [barcode, setBarcode] = useState("");
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const { user: staff } = useAuth();
  const [outcome, setOutcome] = useState<{ fine: Fine; member: string; book: string } | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return activeLoans;
    return activeLoans.filter((l) =>
      needle.split(/\s+/).every((t) => `${l.book.title} ${l.book.isbn} ${l.member.name} ${l.member.memberCode} ${l.member.rollNo}`.toLowerCase().includes(t))
    );
  }, [activeLoans, q]);

  async function receive(l: DeskLoan) {
    const r = await actions.processReturn(l.loan.id);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    if (r.data.fine) setOutcome({ fine: r.data.fine, member: l.member.name, book: l.book.title });
    toast.success(r.message ?? "Returned");
  }

  const paged = usePaged(rows, q, 40);

  async function receiveByBarcode() {
    const code = barcode.trim();
    if (!code) return;
    try {
      const copy = await fetchCopyByBarcode(code);
      if (!copy) return void toast.error(`No copy with barcode ${code.toUpperCase()}.`);
      const l = activeLoans.find((x) => x.loan.id === copy.loanId);
      if (!l) return void toast.error(`Copy ${copy.barcode} is not out on loan.`);
      setBarcode("");
      await receive(l);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't look up that barcode.");
    }
  }

  async function collectNow() {
    if (!outcome) return;
    const { fine, member, book } = outcome;
    setOutcome(null);
    const r = await actions.collectFine(fine.id);
    if (r.ok) {
      toast.success(r.message ?? "Collected");
      setReceipt({ fineId: fine.id, member, reason: `${fine.reason}: ${book}`, amount: fine.amount, paidAt: new Date().toISOString(), staff: staff?.name ?? "Library staff" });
    } else toast.error(r.error);
  }

  const columns = [
    col.display({
      id: "book",
      header: "Book",
      cell: (c) => (
        <div className="flex items-center gap-3">
          <span className="block w-9 shrink-0">
            <BookCover book={c.row.original.book} />
          </span>
          <span className="block max-w-[20rem] truncate font-display font-semibold">{c.row.original.book.title}</span>
        </div>
      ),
    }),
    col.display({
      id: "member",
      header: "Borrowed by",
      cell: (c) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{c.row.original.member.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{memberLine(c.row.original.member)}</span>
        </span>
      ),
    }),
    col.display({ id: "due", header: "Due", cell: (c) => <div><p className="mb-1 text-xs text-muted-foreground">{formatDate(c.row.original.loan.dueAt)}</p><StatusBadges l={c.row.original} /></div> }),
    col.display({
      id: "fine",
      header: "Fine if returned now",
      cell: (c) => (c.row.original.fineIfReturned > 0 ? <span className="font-semibold text-destructive">{formatMoney(c.row.original.fineIfReturned)}</span> : <span className="text-muted-foreground">None</span>),
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: (c) => (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => receive(c.row.original)}>
            <Undo2 /> Receive return
          </Button>
        </div>
      ),
    }),
  ];

  return (
    <div>
      <p className="mb-4 text-sm text-muted-foreground">Members hand books back at the library desk. Overdue books and return requests are listed first.</p>
      <div className="mb-3 flex max-w-md gap-2">
        <Input
          value={barcode}
          onChange={(e) => setBarcode(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void receiveByBarcode())}
          placeholder="Scan the copy's barcode to return it"
          aria-label="Copy barcode"
          autoComplete="off"
          className="h-10 font-mono"
        />
        <Button type="button" variant="outline" className="h-10" onClick={receiveByBarcode} disabled={!barcode.trim()}>
          <Undo2 /> Return
        </Button>
      </div>
      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Book, member name, member ID or roll number" aria-label="Find a loan to return" className="h-10 pl-9" />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={CornerDownLeft}
          title={activeLoans.length === 0 ? "No books are out" : "No loan matches"}
          description={activeLoans.length === 0 ? "Every book is back on the shelf." : "Check the spelling, or search by member ID or roll number."}
          className="py-10"
        />
      ) : (
        <ResponsiveTable
          label="Books on loan"
          data={paged.visible}
          columns={columns}
          getRowId={(l) => l.loan.id}
          renderCard={(l) => (
            <div className="flex gap-3 rounded-xl border bg-card p-3">
              <div className="w-12 shrink-0 self-start">
                <BookCover book={l.book} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 font-display font-semibold leading-snug">{l.book.title}</p>
                <p className="mt-0.5 truncate text-sm">{l.member.name}</p>
                <p className="truncate text-xs text-muted-foreground">{memberLine(l.member)}</p>
                <div className="mt-2">
                  <StatusBadges l={l} />
                </div>
                {l.fineIfReturned > 0 && (
                  <p className="mt-2 text-sm text-destructive">
                    {plural(l.daysOverdue, "day")} late: {formatMoney(l.fineIfReturned)} fine
                  </p>
                )}
                <Button size="sm" className="mt-3" onClick={() => receive(l)}>
                  <Undo2 /> Receive return
                </Button>
              </div>
            </div>
          )}
        />
      )}
      <ShowMore more={paged.more} total={rows.length} size={paged.size} onClick={paged.showMore} />

      <AlertDialog open={outcome !== null} onOpenChange={(o) => !o && setOutcome(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Late fee: {outcome ? formatMoney(outcome.fine.amount) : ""}</AlertDialogTitle>
            <AlertDialogDescription>
              {outcome && `"${outcome.book}" came back ${plural(outcome.fine.daysOverdue, "day")} late. Collect the fee from ${outcome.member} now, or leave it pending on their account.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Leave pending</AlertDialogCancel>
            <AlertDialogAction onClick={collectNow}>Collect {outcome ? formatMoney(outcome.fine.amount) : ""} now</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ReceiptDialog data={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}
