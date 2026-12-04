"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/format";

export interface ReceiptData {
  fineId: string;
  member: string;
  roll?: string;
  department?: string | null;
  reason: string;
  amount: number;
  paidAt: string;
  staff: string;
}

export const receiptNo = (fineId: string) => `R-${fineId.replace(/[^a-z0-9]/gi, "").slice(-8).toUpperCase()}`;

/** A printable acknowledgement of a fine that has been paid at the desk. */
export function ReceiptDialog({ data, onClose }: { data: ReceiptData | null; onClose: () => void }) {
  return (
    <Dialog open={!!data} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader className="print:hidden">
          <DialogTitle>Fine receipt</DialogTitle>
          <DialogDescription>Print it for the student, or close this to skip.</DialogDescription>
        </DialogHeader>
        {data && (
          <div className="print-area rounded-md border bg-white p-5 text-sm text-black">
            <div className="border-b border-dashed pb-3 text-center">
              <p className="text-base font-semibold">MIT Central Library</p>
              <p className="text-xs text-neutral-600">Mallabhum Institute of Technology, Bishnupur</p>
              <p className="mt-2 text-xs font-semibold tracking-wide">FINE RECEIPT</p>
            </div>
            <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-y-1.5">
              <dt className="text-neutral-600">Receipt no.</dt><dd className="font-mono">{receiptNo(data.fineId)}</dd>
              <dt className="text-neutral-600">Date</dt><dd>{new Date(data.paidAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}</dd>
              <dt className="text-neutral-600">Received from</dt><dd>{data.member}</dd>
              {data.roll && (<><dt className="text-neutral-600">Roll number</dt><dd className="font-mono">{data.roll}</dd></>)}
              {data.department && (<><dt className="text-neutral-600">Branch</dt><dd>{data.department}</dd></>)}
              <dt className="text-neutral-600">For</dt><dd>{data.reason}</dd>
            </dl>
            <div className="mt-3 flex items-center justify-between border-y border-dashed py-2.5">
              <span className="font-medium">Amount paid</span>
              <span className="text-lg font-semibold tabular-nums">{formatMoney(data.amount)}</span>
            </div>
            <p className="mt-3 text-xs text-neutral-600">Received by {data.staff}. This is a computer-generated receipt. Keep it until your library dues are cleared.</p>
          </div>
        )}
        <DialogFooter className="print:hidden">
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button onClick={() => window.print()}><Printer /> Print</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
