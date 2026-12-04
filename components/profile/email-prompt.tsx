"use client";

import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useLibrary";
import type { EmailPref } from "@/server/extras";
import { callAction } from "@/store/useLibraryStore";

const KEY = "lms-email-prompt-later";

/** Asked once, politely, the first time a member with an e-mail address signs in. Closing the box asks again next visit. */
export function EmailPrompt() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const eligible = !!user && user.role === "member";

  useEffect(() => {
    if (!eligible) return;
    try { if (sessionStorage.getItem(KEY)) return; } catch { /* private window: ask anyway */ }
    let live = true;
    fetch("/api/extras/prefs", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<EmailPref>) : null))
      .then((p) => { if (live && p && p.optIn === null) setOpen(true); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [eligible, user?.id]);

  if (!eligible) return null;

  async function choose(v: boolean) {
    setBusy(true);
    const r = await callAction("setEmailPref", [v, v && !user?.email ? address : null]);
    setBusy(false);
    if (r.ok) { toast.success(v ? "E-mails are on" : "No e-mails. You can change this in your profile."); setOpen(false); } else setError(r.error);
  }
  const later = (o: boolean) => {
    if (!o) { try { sessionStorage.setItem(KEY, "1"); } catch { /* ignore */ } }
    setOpen(o);
  };

  return (
    <Dialog open={open} onOpenChange={later}>
      <DialogContent>
        <DialogHeader>
          <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary"><Mail className="h-5 w-5" aria-hidden="true" /></div>
          <DialogTitle>Get notifications by e-mail?</DialogTitle>
          <DialogDescription>
            We can send a copy of your due-date reminders, ready holds and fines{user?.email ? <> to <span className="font-medium text-foreground">{user.email}</span></> : " to your e-mail address"}. This is optional. You can turn it off in your profile, and every e-mail has a link to stop them.
          </DialogDescription>
        </DialogHeader>
        {!user?.email && (
          <div className="space-y-1.5">
            <Label htmlFor="ep-email">Your e-mail address</Label>
            <Input id="ep-email" type="email" autoComplete="email" value={address} onChange={(e) => { setAddress(e.target.value); setError(""); }} aria-invalid={!!error} aria-describedby={error ? "ep-err" : undefined} />
          </div>
        )}
        {error && <p id="ep-err" role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" disabled={busy} onClick={() => choose(false)}>No, thanks</Button>
          <Button disabled={busy} onClick={() => choose(true)}>Yes, send e-mails</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
