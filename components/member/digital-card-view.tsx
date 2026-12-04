"use client";

import { policyFor } from "@/lib/policy";
import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { QRCodeSVG } from "qrcode.react";
import { Copy, FlipHorizontal2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAuth, useSettings } from "@/hooks/useLibrary";
import { ordinal } from "@/lib/academics";
import { formatDate } from "@/lib/format";
import { cn, initials } from "@/lib/utils";
import type { User } from "@/types/library";

function Barcode({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    JsBarcode(svg, value, { format: "CODE128", width: 2, height: 64, displayValue: false, margin: 0, background: "transparent", lineColor: "#16151d" });
    // Make the SVG scale to its container instead of using fixed pixel size
    const w = parseFloat(svg.getAttribute("width") ?? "0");
    const h = parseFloat(svg.getAttribute("height") ?? "0");
    if (w && h) {
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
      svg.setAttribute("preserveAspectRatio", "none");
    }
  }, [value]);
  return <svg ref={ref} role="img" aria-label={`Barcode for member ${value}`} className="h-16 w-full" />;
}

const FACE = "absolute inset-0 flex flex-col overflow-hidden rounded-2xl p-4 shadow-xl sm:p-5";

function CardFront({ user }: { user: User }) {
  return (
    <div className={cn(FACE, "bg-[hsl(350_55%_19%)] text-[#f6efe0]")}>
      <div className="ruled pointer-events-none absolute inset-0 opacity-[0.06]" aria-hidden="true" />
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-lg font-semibold leading-none">MIT Library</p>
          <p className="mt-1 truncate text-[11px] text-[#f6efe0]/70">Mallabhum Institute of Technology</p>
        </div>
        <span className="shrink-0 rounded-full bg-[#d9a441] px-2.5 py-0.5 text-[11px] font-semibold text-[#2a1a05]">{user.tier}</span>
      </div>

      <div className="relative mt-auto flex items-end justify-between gap-3 pt-2">
        <div className="min-w-0">
          <Avatar className="mb-2 h-11 w-11 rounded-xl sm:mb-3 sm:h-14 sm:w-14 border-2 border-[#f6efe0]/30">
            <AvatarImage src={user.avatarUrl} alt="" />
            <AvatarFallback className="rounded-xl bg-[#f6efe0]/15 text-[#f6efe0]">{initials(user.name)}</AvatarFallback>
          </Avatar>
          <p className="truncate font-display text-lg font-semibold leading-tight sm:text-xl">{user.name}</p>
          <p className="mt-0.5 text-sm tabular-nums text-[#f6efe0]/80">{user.memberCode}</p>
          {(user.department || user.rollNo) && (
            <p className="truncate text-xs text-[#f6efe0]/70">
              {[user.department, user.semester ? `${ordinal(user.semester)} sem` : null, user.rollNo].filter(Boolean).join(" · ")}
            </p>
          )}
          <span
            className={cn(
              "mt-1.5 inline-flex items-center sm:mt-2 rounded-full px-2 py-0.5 text-[11px] font-semibold",
              user.status === "active" ? "bg-emerald-400/20 text-emerald-200" : "bg-red-400/25 text-red-100"
            )}
          >
            {user.status === "active" ? "Active" : "Suspended"}
          </span>
        </div>
        <div className="shrink-0 rounded-lg bg-white p-1.5 sm:p-2">
          <QRCodeSVG value={user.memberCode} size={92} className="h-[80px] w-[80px] sm:h-[92px] sm:w-[92px]" level="M" marginSize={0} bgColor="#ffffff" fgColor="#16151d" title={`QR code for member ${user.memberCode}`} />
        </div>
      </div>
    </div>
  );
}

function CardBack({ user, maxBooks }: { user: User; maxBooks: number }) {
  return (
    <div className={cn(FACE, "bg-[#fbf7ec] text-[#2a2438]")}>
      <div className="-mx-4 h-8 sm:-mx-5 sm:h-9 bg-[hsl(350_55%_19%)]" aria-hidden="true" />
      <div className="mt-3 rounded-lg bg-white p-3 sm:mt-4 ring-1 ring-black/5">
        <Barcode value={user.memberCode} />
        <p className="mt-1.5 text-center text-xs tabular-nums tracking-[0.2em] text-[#4a4458]">{user.memberCode}</p>
      </div>
      <dl className="mt-auto grid grid-cols-2 gap-3 text-xs">
        <div>
          <dt className="text-[#6b6478]">Member since</dt>
          <dd className="font-semibold">{formatDate(user.joinedAt)}</dd>
        </div>
        <div>
          <dt className="text-[#6b6478]">Loan limit</dt>
          <dd className="font-semibold">{maxBooks} text books at a time</dd>
        </div>
      </dl>
      <p className="mt-3 text-[11px] leading-4 text-[#6b6478]">Show this card or scan either code at the library desk. Please report a lost card right away.</p>
    </div>
  );
}

export function DigitalCardView() {
  const { user } = useAuth();
  const { settings } = useSettings();
  const [flipped, setFlipped] = useState(false);
  const [squash, setSquash] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (!user) return null;

  /*
   * The flip squeezes the card flat, swaps the face, then expands it again. Only 2D transforms are used,
   * so at rest the card has no transform at all and its text and QR code are rendered sharp
   * (a permanent 3D transform makes browsers rasterise the card at low resolution).
   */
  function flip() {
    if (squash) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setFlipped((f) => !f);
      return;
    }
    setSquash(true);
    timer.current = window.setTimeout(() => {
      setFlipped((f) => !f);
      setSquash(false);
    }, 170);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(user!.memberCode);
      toast.success("Member ID copied");
    } catch {
      toast.error("Couldn't copy. Select the ID and copy it manually.");
    }
  }

  return (
    <>
      <PageHeader title="Digital Card" description="Show this at the library desk to collect a reserved book, return one or pay a fine. Tap the card to see the barcode." />

      {user.status === "suspended" && (
        <p role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          This membership is suspended. The card won&apos;t work for borrowing until a librarian reactivates it.
        </p>
      )}

      <div className="mx-auto w-full max-w-md">
        <button
          type="button"
          onClick={flip}
          aria-pressed={flipped}
          aria-label={flipped ? "Showing the barcode side. Flip to the front" : "Showing the front. Flip to see the barcode"}
          className="relative block aspect-[1.2/1] w-full min-[360px]:aspect-[1.4/1] sm:aspect-[1.586/1] rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          style={{ transform: squash ? "scaleX(0.03)" : undefined, transition: "transform 170ms ease-in-out" }}
        >
          {flipped ? <CardBack user={user} maxBooks={policyFor(settings, user, "text").max} /> : <CardFront user={user} />}
        </button>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="outline" onClick={flip}>
            <FlipHorizontal2 /> Flip card
          </Button>
          <Button variant="outline" onClick={copy}>
            <Copy /> Copy member ID
          </Button>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">Turn your screen brightness up when scanning.</p>
      </div>
    </>
  );
}
