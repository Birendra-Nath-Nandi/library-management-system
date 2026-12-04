"use client";

import { useMemo, useState } from "react";
import { DoorClosed, DoorOpen, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useMembers } from "@/hooks/useLibrary";
import { useExtra } from "@/lib/extras-client";
import type { RoomState } from "@/server/extras";
import { callAction } from "@/store/useLibraryStore";

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** Reading-room desk: scan a card or type a roll number to let someone in, and see who is inside. */
export function DeskRoom() {
  const { data, reload } = useExtra<RoomState>("room");
  const members = useMembers();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const q = code.trim().toLowerCase();
  const matches = useMemo(() => {
    if (q.length < 3) return [];
    return members.filter((m) => m.status !== "alumni" && m.status !== "left" && (m.rollNo.toLowerCase().includes(q) || m.memberCode.toLowerCase() === q || m.name.toLowerCase().includes(q))).slice(0, 6);
  }, [members, q]);

  async function checkIn(userId: string) {
    setBusy(true);
    const r = await callAction("checkInVisitor", [userId]);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setError("");
    toast.success(r.message ?? "Checked in");
    setCode("");
    void reload();
  }
  async function checkOut(visitId: string) {
    const r = await callAction("checkOutVisitor", [visitId]);
    if (r.ok) void reload(); else toast.error(r.error);
  }

  const inside = data?.inside.length ?? 0;
  const seats = data?.seats ?? 150;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><DoorOpen className="h-5 w-5" aria-hidden="true" /> Check someone in</CardTitle>
          <CardDescription>Scan the digital card, or type a roll number, member code or name.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input aria-label="Roll number, member code or name" autoComplete="off" value={code} onChange={(e) => { setCode(e.target.value); setError(""); }} placeholder="Roll number or name" />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {matches.length > 0 && (
            <ul className="divide-y rounded-md border">
              {matches.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 p-2.5">
                  <span className="min-w-0 text-sm"><span className="block truncate font-medium">{m.name}</span><span className="block truncate text-muted-foreground">{m.rollNo || m.memberCode}{m.department ? `, ${m.department}` : ""}</span></span>
                  <Button size="sm" disabled={busy} onClick={() => checkIn(m.id)}>{busy ? <Loader2 className="animate-spin" /> : null} Check in</Button>
                </li>
              ))}
            </ul>
          )}
          {q.length >= 3 && matches.length === 0 && <p className="text-sm text-muted-foreground">No member matches that.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Inside now</CardTitle>
          <CardDescription>{inside} of {seats} seats in use. {data?.today ?? 0} visits today.</CardDescription>
          <Progress value={(inside / seats) * 100} aria-label="Seats in use" className="mt-2 h-2" />
        </CardHeader>
        <CardContent>
          {!inside ? <p className="text-sm text-muted-foreground">Nobody is checked in.</p> : (
            <ul className="max-h-[28rem] divide-y overflow-y-auto rounded-md border">
              {data!.inside.map((v) => (
                <li key={v.visitId} className="flex items-center justify-between gap-3 p-2.5">
                  <span className="min-w-0 text-sm"><span className="block truncate font-medium">{v.name}</span><span className="block text-muted-foreground">{v.roll || "Staff"}{v.department ? `, ${v.department}` : ""} · since {time(v.enteredAt)}</span></span>
                  <Button size="sm" variant="outline" onClick={() => checkOut(v.visitId)}><DoorClosed /> Check out</Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
