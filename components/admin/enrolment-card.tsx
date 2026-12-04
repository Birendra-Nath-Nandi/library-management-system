"use client";

import { Check, Copy, Printer } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getDepartment, INSTITUTE, ordinal } from "@/lib/academics";

import type { User } from "@/types/library";

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it manually.");
    }
  }
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="truncate font-medium tabular-nums">{value}</p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={copy} aria-label={`Copy ${label}`}>
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

/** Shown right after enrolment: the printable library card plus the one-time sign-in details. */
export function EnrolmentCard({ user, tempPassword, onDone }: { user: User; tempPassword: string; onDone: () => void }) {
  const dept = user.department ? `${getDepartment(user.department)?.short ?? user.department}${user.semester ? `, ${ordinal(user.semester)} semester` : ""}` : user.tier;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">
          <strong className="font-semibold">{user.name}</strong> is enrolled. Print the card, then give the student their sign-in details. The password is only shown here.
        </p>

        <div id="print-card" className="mx-auto w-full max-w-sm rounded-2xl bg-[hsl(350_55%_19%)] p-5 text-[#f6efe0] shadow-lg print:shadow-none">
          <div className="flex items-start justify-between">
            <div>
              <p className="font-display text-lg font-semibold leading-none">{INSTITUTE.short} Library</p>
              <p className="mt-1 text-[11px] text-[#f6efe0]/70">{INSTITUTE.name}</p>
            </div>
            <span className="rounded-full bg-[#d9a441] px-2.5 py-0.5 text-[11px] font-semibold text-[#2a1a05]">{user.tier}</span>
          </div>
          <div className="mt-6 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-display text-xl font-semibold leading-tight">{user.name}</p>
              <p className="mt-0.5 text-sm text-[#f6efe0]/80">{dept}</p>
              {user.rollNo && <p className="text-sm text-[#f6efe0]/80">Roll {user.rollNo}</p>}
              <p className="mt-2 text-base font-semibold tabular-nums tracking-wide">{user.memberCode}</p>
            </div>
            <div className="shrink-0 rounded-lg bg-white p-2">
              <QRCodeSVG value={user.memberCode} size={84} level="M" marginSize={0} bgColor="#ffffff" fgColor="#16151d" title={`QR code for ${user.memberCode}`} />
            </div>
          </div>
        </div>

        <div className="divide-y rounded-lg border px-3">
          <CopyRow label="Sign-in email" value={user.email} />
          <CopyRow label="Temporary password" value={tempPassword} />
        </div>
        <p className="text-xs text-muted-foreground">Ask the student to change the password from their Profile page after the first sign-in.</p>
      </div>
      <div className="pb-safe flex shrink-0 justify-end gap-2 border-t px-5 pt-3 [--pb-base:0.75rem]">
        <Button type="button" variant="outline" onClick={() => window.print()}>
          <Printer /> Print card
        </Button>
        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
