"use client";

import { useCallback, useEffect, useState } from "react";
import { BookOpenCheck, Coins, RefreshCw, ScanLine, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { CardScannerDialog } from "@/components/admin/card-scanner";
import { ReceiptDialog, type ReceiptData } from "@/components/admin/fine-receipt";
import { BookPicker, memberLine } from "@/components/admin/pickers";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useEligibility } from "@/hooks/useAdmin";
import { useAuth, useLibraryActions, useMemberPortal, useMembers } from "@/hooks/useLibrary";
import { findMemberByCard } from "@/lib/card";
import { dueLabel, formatDate, formatMoney, plural } from "@/lib/format";
import { initials } from "@/lib/utils";
import type { User } from "@/types/library";

export const QUICK_SCAN_EVENT = "lms:quick-scan";
export const openQuickScan = () => window.dispatchEvent(new Event(QUICK_SCAN_EVENT));

function MemberPanel({ userId, onScanAnother }: { userId: string; onScanAnother: () => void }) {
  const actions = useLibraryActions();
  const { user: staff } = useAuth();
  const p = useMemberPortal(userId);
  const [bookId, setBookId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const eligibility = useEligibility(userId, bookId);
  const user = p.user;
  if (!user) return null;

  const pending = p.fines.filter((f) => f.status === "pending");
  const owed = p.kpis.unpaidFines;
  const accruing = p.kpis.accruingFines;
  const overdueCount = p.activeLoans.filter((l) => l.status === "overdue").length;

  async function giveBack(loanId: string, title: string) {
    const r = await actions.processReturn(loanId);
    if (!r.ok) return void toast.error(r.error);
    toast.success(r.message ?? `Returned "${title}"`);
  }
  async function renew(loanId: string) {
    const r = await actions.renewLoan(loanId);
    if (r.ok) toast.success(r.message ?? "Renewed");
    else toast.error(r.error);
  }
  async function collect(fineId: string) {
    const f = pending.find((x) => x.id === fineId);
    if (!f || !user) return;
    const r = await actions.collectFine(fineId);
    if (!r.ok) return void toast.error(r.error);
    toast.success(r.message ?? "Collected");
    setReceipt({ fineId, member: user.name, roll: user.rollNo, department: user.department, reason: f.reason, amount: f.amount, paidAt: new Date().toISOString(), staff: staff?.name ?? "Library staff" });
  }
  async function issue() {
    if (!bookId || !user) return;
    const r = await actions.issueLoan(user.id, bookId, "card_scan");
    if (r.ok) {
      toast.success(r.message ?? "Issued");
      setBookId(null);
    } else toast.error(r.error);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
        <Avatar className="h-12 w-12">
          <AvatarImage src={user.avatarUrl} alt="" />
          <AvatarFallback>{initials(user.name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{user.name}</p>
          <p className="truncate text-sm text-muted-foreground">{memberLine(user)}</p>
        </div>
        {user.status === "suspended" && <Badge variant="destructive">Suspended</Badge>}
      </div>

      <section aria-label="Answers for the member" className="rounded-xl border bg-card p-4">
        <h3 className="mb-2 font-display text-base font-semibold">Quick answers</h3>
        <ul className="space-y-1.5 text-sm">
          <li>
            <span className="text-muted-foreground">Fine: </span>
            <strong className={owed > 0 ? "text-destructive" : ""}>{owed > 0 ? `${formatMoney(owed)} to pay` : "Nothing to pay"}</strong>
            {accruing > 0 && <span className="text-muted-foreground"> ({formatMoney(accruing)} more has built up on books not yet returned)</span>}
          </li>
          <li>
            <span className="text-muted-foreground">Books out: </span>
            <strong>{p.activeLoans.length} of {p.kpis.maxBooks}</strong>
            {overdueCount > 0 && <span className="text-destructive"> ({overdueCount} overdue)</span>}
          </li>
          {p.kpis.nextDue && (
            <li>
              <span className="text-muted-foreground">Next book due: </span>
              <strong>{dueLabel(p.kpis.nextDue.daysLeft)}</strong>
              <span className="text-muted-foreground"> ({formatDate(p.kpis.nextDue.loan.dueAt)})</span>
            </li>
          )}
          {p.queue.length > 0 && (
            <li>
              <span className="text-muted-foreground">Waiting for: </span>
              <strong>{plural(p.queue.length, "book")}</strong>
              {p.queue.some((q) => q.reservation.status === "ready") && <span> ({p.queue.filter((q) => q.reservation.status === "ready").length} ready to collect)</span>}
            </li>
          )}
        </ul>
      </section>

      <section aria-label="Books on loan">
        <h3 className="mb-2 font-display text-base font-semibold">On loan</h3>
        {p.activeLoans.length === 0 ? (
          <p className="text-sm text-muted-foreground">No books on loan.</p>
        ) : (
          <ul className="space-y-2">
            {p.activeLoans.map((l) => (
              <li key={l.loan.id} className="rounded-lg border p-3">
                <p className="line-clamp-2 font-medium leading-snug">{l.book.title}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant={l.status === "overdue" ? "destructive" : l.daysLeft <= 3 ? "warning" : "secondary"}>{dueLabel(l.daysLeft)}</Badge>
                  <span>Due {formatDate(l.loan.dueAt)}</span>
                  {l.accruingFine > 0 && <span className="font-medium text-destructive">Fine so far {formatMoney(l.accruingFine)}</span>}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => giveBack(l.loan.id, l.book.title)}>
                    <Undo2 /> Receive return
                  </Button>
                  <Button size="sm" variant="outline" disabled={!l.renewal.allowed} title={l.renewal.allowed ? undefined : l.renewal.reason} onClick={() => renew(l.loan.id)}>
                    <RefreshCw /> Renew
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {pending.length > 0 && (
        <section aria-label="Unpaid fines">
          <h3 className="mb-2 font-display text-base font-semibold">Unpaid fines</h3>
          <ul className="space-y-2">
            {pending.map((f) => (
              <li key={f.id} className="flex items-center gap-3 rounded-lg border p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{f.reason}</p>
                  <p className="text-xs text-muted-foreground">{formatDate(f.createdAt)}</p>
                </div>
                <strong className="text-destructive">{formatMoney(f.amount)}</strong>
                <Button size="sm" onClick={() => collect(f.id)}>
                  <Coins /> Collect
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Issue a book" className="space-y-3 rounded-xl border p-3">
        <h3 className="font-display text-base font-semibold">Issue a book</h3>
        <BookPicker id="quick-issue-book" label="Book to issue" value={bookId} onChange={setBookId} />
        {eligibility && !eligibility.eligible && (
          <ul role="alert" className="space-y-1 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {eligibility.reasons.map((r) => (
              <li key={r.code}>{r.message}</li>
            ))}
          </ul>
        )}
        <Button onClick={issue} disabled={!bookId || !eligibility || !eligibility.eligible}>
          <BookOpenCheck /> Issue book
        </Button>
      </section>

      <Button variant="outline" onClick={onScanAnother}>
        <ScanLine /> Scan a different card
      </Button>
      <ReceiptDialog data={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}

/** One scan button for the whole desk: identify anyone, answer their questions, or act for them. */
export function QuickScan({ className }: { className?: string }) {
  const members = useMembers();
  const [scanning, setScanning] = useState(false);
  const [member, setMember] = useState<User | null>(null);

  useEffect(() => {
    const open = () => setScanning(true);
    window.addEventListener(QUICK_SCAN_EVENT, open);
    return () => window.removeEventListener(QUICK_SCAN_EVENT, open);
  }, []);

  const onResult = useCallback(
    (code: string) => {
      const found = findMemberByCard(members, code);
      if (!found) {
        toast.error("That isn't a library card for this library.");
        return false;
      }
      setScanning(false);
      setMember(found);
      return true;
    },
    [members]
  );

  return (
    <>
      <Button variant="outline" onClick={() => setScanning(true)} className={className} aria-label="Scan a library card">
        <ScanLine aria-hidden="true" />
        <span className="hidden lg:inline">Scan card</span>
      </Button>
      <CardScannerDialog
        open={scanning}
        onOpenChange={setScanning}
        title="Scan a library card"
        description="Works for students and faculty, with or without the app. Hold their card or the digital card in front of the camera."
        onResult={onResult}
      />
      <Dialog open={member !== null} onOpenChange={(o) => !o && setMember(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Library card</DialogTitle>
            <DialogDescription>Answer questions or act for this member.</DialogDescription>
          </DialogHeader>
          {member && (
            <MemberPanel
              userId={member.id}
              onScanAnother={() => {
                setMember(null);
                setScanning(true);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
