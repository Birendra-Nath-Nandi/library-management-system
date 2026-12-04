"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { createColumnHelper } from "@tanstack/react-table";
import { BadgeIndianRupee, Plus } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { ReceiptDialog, type ReceiptData } from "@/components/admin/fine-receipt";
import { MemberPicker, memberLine } from "@/components/admin/pickers";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ResponsiveOverlay } from "@/components/shared/responsive-overlay";
import { ResponsiveTable } from "@/components/shared/responsive-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDesk, type DeskFine } from "@/hooks/useAdmin";
import { useAuth, useLibraryActions } from "@/hooks/useLibrary";
import { fineAdjustSchema, manualFineSchema } from "@/lib/schemas";
import { formatDate, formatMoney } from "@/lib/format";

const col = createColumnHelper<DeskFine>();

function reasonOf(f: DeskFine) {
  return f.book ? `${f.fine.reason}: ${f.book.title}` : f.fine.reason;
}

function AdjustForm({ row, onDone }: { row: DeskFine; onDone: () => void }) {
  const actions = useLibraryActions();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof fineAdjustSchema>>({ resolver: zodResolver(fineAdjustSchema), defaultValues: { amount: row.fine.amount } });
  return (
    <form
      noValidate
      className="space-y-4 p-5"
      onSubmit={handleSubmit(async ({ amount }) => {
        const r = await actions.adjustFine(row.fine.id, amount);
        if (r.ok) {
          toast.success(r.message ?? "Updated");
          onDone();
        } else toast.error(r.error);
      })}
    >
      <p className="text-sm text-muted-foreground">
        {row.member.name} · originally {formatMoney(row.fine.originalAmount)}. The original amount stays on record.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="adj-amount">New amount (₹)</Label>
        <Input id="adj-amount" type="number" inputMode="decimal" step="0.5" {...register("amount", { valueAsNumber: true })} />
        {errors.amount && <p role="alert" className="text-xs text-destructive">{errors.amount.message}</p>}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit">Save amount</Button>
      </div>
    </form>
  );
}

function ManualFineForm({ onDone }: { onDone: () => void }) {
  const actions = useLibraryActions();
  const [memberId, setMemberId] = useState<string | null>(null);
  const [memberError, setMemberError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof manualFineSchema>>({ resolver: zodResolver(manualFineSchema), defaultValues: { reason: "" } });
  return (
    <form
      noValidate
      className="space-y-4 p-5"
      onSubmit={handleSubmit(async ({ amount, reason }) => {
        if (!memberId) {
          setMemberError("Choose the member to charge.");
          return;
        }
        const r = await actions.addManualFine(memberId, amount, reason);
        if (r.ok) {
          toast.success(r.message ?? "Fine added");
          onDone();
        } else toast.error(r.error);
      })}
    >
      <MemberPicker id="fine-member" label="Member" value={memberId} onChange={(id) => { setMemberId(id); setMemberError(null); }} />
      {memberError && <p role="alert" className="text-xs text-destructive">{memberError}</p>}
      <div className="space-y-1.5">
        <Label htmlFor="fine-amount">Amount (₹)</Label>
        <Input id="fine-amount" type="number" inputMode="decimal" step="0.5" {...register("amount", { valueAsNumber: true })} />
        {errors.amount && <p role="alert" className="text-xs text-destructive">{errors.amount.message}</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="fine-reason">Reason</Label>
        <Input id="fine-reason" placeholder="e.g. Damaged cover, lost book" {...register("reason")} />
        {errors.reason && <p role="alert" className="text-xs text-destructive">{errors.reason.message}</p>}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit">Add fine</Button>
      </div>
    </form>
  );
}

export function DeskFines() {
  const actions = useLibraryActions();
  const { pendingFines, settledFines } = useDesk();
  const [adjusting, setAdjusting] = useState<DeskFine | null>(null);
  const [waiving, setWaiving] = useState<DeskFine | null>(null);
  const [adding, setAdding] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const { user: staff } = useAuth();
  const isLibrarian = staff?.staffRole !== "assistant"; // the library assistant works the desk but cannot waive or change fines
  const total = pendingFines.reduce((s, f) => s + f.fine.amount, 0);

  async function collect(row: DeskFine) {
    const r = await actions.collectFine(row.fine.id);
    if (r.ok) {
      toast.success(r.message ?? "Collected");
      setReceipt(receiptFor(row, new Date().toISOString()));
    } else toast.error(r.error);
  }
  const receiptFor = (row: DeskFine, paidAt: string): ReceiptData => ({
    fineId: row.fine.id, member: row.member.name, roll: row.member.rollNo || undefined, department: row.member.department, reason: reasonOf(row), amount: row.fine.amount, paidAt, staff: staff?.name ?? "Library staff",
  });

  const columns = [
    col.display({
      id: "member",
      header: "Member",
      cell: (c) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{c.row.original.member.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{memberLine(c.row.original.member)}</span>
        </span>
      ),
    }),
    col.display({ id: "reason", header: "Reason", cell: (c) => <span className="block max-w-[22rem] truncate text-sm">{reasonOf(c.row.original)}</span> }),
    col.display({ id: "date", header: "Charged", cell: (c) => <span className="text-sm text-muted-foreground">{formatDate(c.row.original.fine.createdAt)}</span> }),
    col.display({
      id: "amount",
      header: "Amount",
      cell: (c) => (
        <span className="font-semibold tabular-nums">
          {formatMoney(c.row.original.fine.amount)}
          {c.row.original.fine.amount !== c.row.original.fine.originalAmount && <span className="ml-1 text-xs font-normal text-muted-foreground line-through">{formatMoney(c.row.original.fine.originalAmount)}</span>}
        </span>
      ),
    }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: (c) => (
        <div className="flex justify-end gap-1.5">
          <Button size="sm" onClick={() => collect(c.row.original)}>
            Collect
          </Button>
          {isLibrarian && (
            <>
              <Button size="sm" variant="outline" onClick={() => setAdjusting(c.row.original)}>
                Adjust
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setWaiving(c.row.original)}>
                Waive
              </Button>
            </>
          )}
        </div>
      ),
    }),
  ];

  return (
    <div className="space-y-8">
      <section aria-labelledby="fines-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="fines-heading" className="text-xl font-semibold">
              Unpaid fines
            </h2>
            <p className="text-sm text-muted-foreground">
              {pendingFines.length === 0 ? "Nothing to collect." : `${formatMoney(total)} across ${pendingFines.length} ${pendingFines.length === 1 ? "fine" : "fines"}. Fees are paid in cash at the library desk.`}
            </p>
          </div>
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus /> Add a fine
          </Button>
        </div>
        {pendingFines.length === 0 ? (
          <EmptyState icon={BadgeIndianRupee} title="All fines are settled" description="Late fees from returned books appear here until they are collected or waived." className="py-10" />
        ) : (
          <ResponsiveTable
            label="Unpaid fines"
            data={pendingFines}
            columns={columns}
            getRowId={(f) => f.fine.id}
            renderCard={(f) => (
              <div className="rounded-xl border bg-card p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{f.member.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{memberLine(f.member)}</p>
                  </div>
                  <p className="shrink-0 font-display text-xl font-semibold tabular-nums">{formatMoney(f.fine.amount)}</p>
                </div>
                <p className="mt-2 text-sm">{reasonOf(f)}</p>
                <p className="text-xs text-muted-foreground">Charged {formatDate(f.fine.createdAt)}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => collect(f)}>
                    Collect
                  </Button>
                  {isLibrarian && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => setAdjusting(f)}>
                        Adjust
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setWaiving(f)}>
                        Waive
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )}
          />
        )}
      </section>

      {settledFines.length > 0 && (
        <section aria-labelledby="settled-heading">
          <h2 id="settled-heading" className="mb-3 text-xl font-semibold">
            Recently settled
          </h2>
          <ul className="divide-y rounded-xl border bg-card">
            {settledFines.slice(0, 6).map((f) => (
              <li key={f.fine.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{f.member.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{reasonOf(f)}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="tabular-nums">{formatMoney(f.fine.status === "waived" ? f.fine.originalAmount : f.fine.amount)}</span>
                  <Badge variant={f.fine.status === "paid" ? "success" : "secondary"}>{f.fine.status === "paid" ? "Paid" : "Waived"}</Badge>
                  {f.fine.status === "paid" && <Button size="sm" variant="ghost" onClick={() => setReceipt(receiptFor(f, f.fine.resolvedAt ?? f.fine.createdAt))}>Receipt</Button>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ResponsiveOverlay open={!!adjusting} onOpenChange={(o) => !o && setAdjusting(null)} title="Adjust fine" widthClass="max-w-md">
        {adjusting && <AdjustForm key={adjusting.fine.id} row={adjusting} onDone={() => setAdjusting(null)} />}
      </ResponsiveOverlay>
      <ResponsiveOverlay open={adding} onOpenChange={setAdding} title="Add a fine" description="For damaged or lost books, or anything not covered by late fees." widthClass="max-w-md">
        {adding && <ManualFineForm onDone={() => setAdding(false)} />}
      </ResponsiveOverlay>
      <ConfirmDialog
        open={!!waiving}
        onOpenChange={(o) => !o && setWaiving(null)}
        title="Waive this fine?"
        description={waiving ? `${waiving.member.name} will no longer owe ${formatMoney(waiving.fine.amount)}. This is recorded in the activity log.` : ""}
        confirmLabel="Waive fine"
        cancelLabel="Keep fine"
        onConfirm={async () => {
          if (!waiving) return;
          const target = waiving;
          setWaiving(null);
          const r = await actions.waiveFine(target.fine.id);
          if (r.ok) toast.success(r.message ?? "Waived");
          else toast.error(r.error);
        }}
      />
      <ReceiptDialog data={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}
