"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff, Keyboard, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CardVerification } from "@/types/library";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  /** Return false when the code was rejected so the camera keeps looking. */
  onResult: (code: string, via: CardVerification) => boolean | void;
}

const REGION_ID = "card-scanner-region";

function describeCameraError(e: unknown): string {
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/NotAllowed|Permission|denied/i.test(text)) return "Camera access is blocked. Allow the camera for this site in your browser settings, then try again.";
  if (/NotFound|DevicesNotFound|no camera/i.test(text)) return "No camera was found on this device.";
  if (/NotReadable|TrackStart|in use/i.test(text)) return "The camera is being used by another app. Close it and try again.";
  return "The camera couldn't start. You can type the member ID instead.";
}

/** Phone-camera scanner for QR codes and Code 128 barcodes, with a typed-ID fallback for damaged cards. */
export function CardScannerDialog({ open, onOpenChange, title = "Scan the library card", description = "Hold the card or the digital card on the student's phone in front of the camera.", onResult }: Props) {
  const [region, setRegion] = useState<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"starting" | "scanning" | "error">("starting");
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const resultRef = useRef(onResult);
  resultRef.current = onResult;

  useEffect(() => {
    if (!open || !region) return;
    let cancelled = false;
    let started = false;
    let locked = false;
    let scanner: import("html5-qrcode").Html5Qrcode | null = null;
    setStatus("starting");
    setError(null);

    (async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setStatus("error");
        setError("The camera only works on a secure (HTTPS) page or on localhost. Type the member ID instead, or open the site over HTTPS.");
        return;
      }
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
        if (cancelled) return;
        scanner = new Html5Qrcode(REGION_ID, { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE, Html5QrcodeSupportedFormats.CODE_128], verbose: false });
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: (w, h) => ({ width: Math.floor(Math.min(w, h) * 0.8), height: Math.floor(Math.min(w, h) * 0.8) }) },
          (text) => {
            if (locked) return;
            locked = true;
            const accepted = resultRef.current(text, "card_scan");
            // Rejected code: pause a moment (avoids toast spam), then keep looking
            if (accepted === false) setTimeout(() => (locked = false), 1500);
          },
          () => {}
        );
        started = true;
        if (cancelled) {
          await scanner.stop();
          return;
        }
        setStatus("scanning");
      } catch (e) {
        if (cancelled) return;
        setStatus("error");
        setError(describeCameraError(e));
      }
    })();

    return () => {
      cancelled = true;
      if (scanner && started) {
        const s = scanner;
        s.stop().then(() => s.clear()).catch(() => {});
      }
    };
  }, [open, region]);

  function submitManual(e: React.FormEvent) {
    e.preventDefault();
    if (!manual.trim()) return;
    const accepted = onResult(manual, "manual_id");
    if (accepted !== false) setManual("");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-4">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-black">
          <div id={REGION_ID} ref={setRegion} className="h-full w-full [&_video]:!h-full [&_video]:!w-full [&_video]:object-cover" />
          {status === "starting" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-white/80">
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
              Starting the camera
            </div>
          )}
          {status === "error" && (
            <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-white/90">
              <CameraOff className="h-7 w-7" aria-hidden="true" />
              {error}
            </div>
          )}
        </div>
        <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
          {status === "scanning" ? "Looking for a card. Keep the code inside the square." : "Waiting for the camera."}
        </p>

        <form onSubmit={submitManual} className="space-y-1.5 border-t pt-4">
          <Label htmlFor="manual-card" className="flex items-center gap-2 text-sm">
            <Keyboard className="h-4 w-4" aria-hidden="true" /> Card damaged or camera unavailable?
          </Label>
          <div className="flex gap-2">
            <Input id="manual-card" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Member ID, e.g. MIT-2025-0001" autoComplete="off" autoCapitalize="characters" />
            <Button type="submit" variant="outline" disabled={!manual.trim()}>
              Use ID
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Typed IDs are marked as such in the activity log.</p>
        </form>
      </DialogContent>
    </Dialog>
  );
}
