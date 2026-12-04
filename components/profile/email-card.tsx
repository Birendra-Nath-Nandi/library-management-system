"use client";

import { useState } from "react";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useExtra } from "@/lib/extras-client";
import type { EmailPref, OutboxRow } from "@/server/extras";
import { callAction } from "@/store/useLibraryStore";

/** Profile: turn e-mail copies of notifications on or off, and read what has been sent. */
export function EmailCard({ email }: { email: string }) {
  const prefs = useExtra<EmailPref>("prefs");
  const outbox = useExtra<OutboxRow[]>("outbox");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const on = prefs.data?.optIn === true;

  async function set(v: boolean) {
    setBusy(true);
    const r = await callAction("setEmailPref", [v, v && !email ? address : null]);
    setBusy(false);
    if (r.ok) { toast.success(r.message ?? "Saved"); void prefs.reload(); } else toast.error(r.error);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Mail className="h-5 w-5" aria-hidden="true" /> E-mail notifications</CardTitle>
        <CardDescription>
          {email ? <>Get a copy of your due-date reminders, ready holds and fines at <span className="font-medium text-foreground">{email}</span>. It is your choice and you can change it any time. Every e-mail has a link to stop them.</> : "Add your e-mail address below to get notifications by e-mail."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm" aria-live="polite">E-mails are <span className="font-semibold">{prefs.data?.optIn === null ? "not set up yet" : on ? "on" : "off"}</span>.</p>
          <Button size="sm" variant={on ? "outline" : "default"} disabled={busy || (!email && !on && !address.includes("@")) || prefs.loading} onClick={() => set(!on)}>{on ? "Turn off" : "Turn on"}</Button>
        </div>
        {!email && !on && <Input type="email" aria-label="Your e-mail address" placeholder="name@example.com" autoComplete="email" value={address} onChange={(e) => setAddress(e.target.value)} className="max-w-sm" />}
        {outbox.data && outbox.data.length > 0 && (
          <div>
            <p className="mb-1.5 text-sm font-medium">Sent to you</p>
            <ul className="divide-y rounded-md border text-sm">
              {outbox.data.slice(0, 8).map((m) => (
                <li key={m.id}>
                  <button type="button" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)} className="flex w-full justify-between gap-3 p-2.5 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="truncate">{m.subject}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{new Date(m.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                  </button>
                  {open === m.id && <pre className="whitespace-pre-wrap border-t bg-muted/40 p-2.5 font-sans">{m.body}</pre>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
