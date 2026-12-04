"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { code39 } from "@/lib/barcode";

export interface LabelItem { barcode: string; title: string; kind?: string }

function Barcode({ value }: { value: string }) {
  const { width, bars } = code39(value);
  return (
    <svg viewBox={`0 0 ${width} 30`} preserveAspectRatio="none" role="img" aria-label={`Barcode ${value}`} className="h-9 w-full">
      {bars.map((b, i) => <rect key={i} x={b.x} y={0} width={b.w} height={30} fill="#000" />)}
    </svg>
  );
}

/** Sticker sheet: one label per copy, ready to print on plain paper or a label sheet and cut out. */
export function LabelSheet({ labels, onClose }: { labels: LabelItem[] | null; onClose: () => void }) {
  return (
    <Dialog open={!!labels} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader className="print:hidden">
          <DialogTitle>Barcode labels</DialogTitle>
          <DialogDescription>{labels?.length ?? 0} labels. Print, cut and stick one inside each copy. Scanners at the desk read them directly.</DialogDescription>
        </DialogHeader>
        <div className="print-area grid grid-cols-2 gap-2 bg-white p-2 text-black sm:grid-cols-3">
          {labels?.map((l) => (
            <div key={l.barcode} className="break-inside-avoid rounded border border-neutral-400 p-2">
              <p className="truncate text-[10px] font-semibold leading-tight">MIT Central Library</p>
              <Barcode value={l.barcode} />
              <p className="text-center font-mono text-[11px] leading-tight">{l.barcode}</p>
              <p className="line-clamp-2 text-[9px] leading-tight text-neutral-700">{l.title}</p>
            </div>
          ))}
        </div>
        <DialogFooter className="print:hidden">
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button onClick={() => window.print()}><Printer /> Print labels</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
