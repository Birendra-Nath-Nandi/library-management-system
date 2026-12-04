"use client";

import { useCallback, useEffect, useState } from "react";
import { createColumnHelper } from "@tanstack/react-table";
import { BookOpenCheck, PackageCheck, ScanLine, X } from "lucide-react";
import { toast } from "sonner";
import { CardScannerDialog } from "@/components/admin/card-scanner";
import { BookPicker, memberLine } from "@/components/admin/pickers";
import { BookCover } from "@/components/shared/book-cover";
import { EmptyState } from "@/components/shared/empty-state";
import { ResponsiveTable } from "@/components/shared/responsive-table";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDesk, useEligibility, type DeskPickup } from "@/hooks/useAdmin";
import { useLibraryActions, useMembers, useSettings } from "@/hooks/useLibrary";
import { findMemberByCard } from "@/lib/card";
import { fetchCopyByBarcode } from "@/lib/copies-client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDate, plural } from "@/lib/format";
import { calendarDaysBetween } from "@/lib/rules";
import { initials } from "@/lib/utils";
import type { CardVerification, User } from "@/types/library";

const col = createColumnHelper<DeskPickup>();
/** A scanned card stays trusted for the length of one visit to the desk */
const VERIFIED_MS = 5 * 60 * 1000;

interface Verified {
  user: User;
  via: CardVerification;
}
type ScanIntent = { kind: "identify" } | { kind: "handover"; pickup: DeskPickup };

function HoldBadge({ p }: { p: DeskPickup }) {
  if (p.expired) return <Badge variant="destructive">Hold expired</Badge>;
  const left = p.reservation.holdExpiresAt ? calendarDaysBetween(new Date(), p.reservation.holdExpiresAt) : null;
  if (left === null) return <Badge variant="secondary">No expiry</Badge>;
  return <Badge variant={left <= 0 ? "warning" : "success"}>{left <= 0 ? "Expires today" : `Expires in ${plural(left, "day")}`}</Badge>;
}

function VerifiedMember({ v, onChange }: { v: Verified; onChange: () => void }) {
  const { user } = v;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
      <Avatar className="h-11 w-11">
        <AvatarImage src={user.avatarUrl} alt="" />
        <AvatarFallback>{initials(user.name)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{user.name}</p>
        <p className="truncate text-sm text-muted-foreground">{memberLine(user)}</p>
        <p className="text-xs text-muted-foreground">{v.via === "card_scan" ? "Card scanned" : "ID typed in, no scan"}</p>
      </div>
      {user.status === "suspended" && <Badge variant="destructive">Suspended</Badge>}
      <Button variant="outline" size="sm" onClick={onChange}>
        <ScanLine /> Scan a different card
      </Button>
    </div>
  );
}

export function DeskIssue() {
  const actions = useLibraryActions();
  const { pickups } = useDesk();
  const { settings } = useSettings();
  const members = useMembers();
  const [verified, setVerified] = useState<Verified | null>(null);
  const [intent, setIntent] = useState<ScanIntent | null>(null);
  const [bookId, setBookIdRaw] = useState<string | null>(null);
  const [barcode, setBarcode] = useState("");
  const [scanned, setScanned] = useState<string | null>(null);
  const setBookId = useCallback((id: string | null) => {
    setBookIdRaw(id);
    setScanned(null);
  }, []);
  const eligibility = useEligibility(verified?.user.id ?? null, bookId);

  // A scan only covers one visit; after a few minutes the next student has to scan again
  useEffect(() => {
    if (!verified) return;
    const t = setTimeout(() => {
      setVerified(null);
      setBookId(null);
    }, VERIFIED_MS);
    return () => clearTimeout(t);
  }, [verified, setBookId]);

  const issue = useCallback(
    async (member: User, bookIdToIssue: string, via: CardVerification, copyBarcode?: string) => {
      const r = await actions.issueLoan(member.id, bookIdToIssue, via, copyBarcode);
      if (r.ok) toast.success(r.message ?? "Issued");
      else toast.error(r.error);
      return r.ok;
    },
    [actions]
  );

  function handleScan(code: string, via: CardVerification): boolean {
    const member = findMemberByCard(members, code);
    if (!member) {
      toast.error("That isn't a library card for this library.");
      return false;
    }
    if (intent?.kind === "handover" && member.id !== intent.pickup.member.id) {
      toast.error(`This card belongs to ${member.name}, not ${intent.pickup.member.name}.`);
      return false;
    }
    setVerified({ user: member, via });
    setBookId(null);
    toast.success(`Card verified: ${member.name}`);
    if (intent?.kind === "handover") void issue(member, intent.pickup.book.id, via);
    setIntent(null);
    return true;
  }

  function handOver(p: DeskPickup) {
    if (verified && verified.user.id === p.member.id) void issue(p.member, p.book.id, verified.via);
    else setIntent({ kind: "handover", pickup: p });
  }
  async function release(p: DeskPickup) {
    const r = await actions.cancelReservation(p.reservation.id);
    if (r.ok) toast.success(`Reservation released. "${p.book.title}" is back on the shelf.`);
    else toast.error(r.error);
  }
  async function issueWalkIn() {
    if (!verified || !bookId) return;
    if (await issue(verified.user, bookId, verified.via, scanned ?? undefined)) {
      setBookId(null);
      setBarcode("");
    }
  }
  async function lookupBarcode() {
    const code = barcode.trim();
    if (!code) return;
    try {
      const copy = await fetchCopyByBarcode(code);
      if (!copy) toast.error(`No copy with barcode ${code.toUpperCase()}.`);
      else if (copy.status !== "available") toast.error(`Copy ${copy.barcode} is not on the shelf (${copy.status.replace("_", " ")}).`);
      else {
        setBookIdRaw(copy.bookId);
        setScanned(copy.barcode);
        toast.success(`Copy ${copy.barcode} selected`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't look up that barcode.");
    }
  }

  const columns = [
    col.display({
      id: "book",
      header: "Book",
      cell: (c) => (
        <div className="flex items-center gap-3">
          <span className="block w-9 shrink-0">
            <BookCover book={c.row.original.book} />
          </span>
          <span className="min-w-0">
            <span className="block max-w-[20rem] truncate font-display font-semibold">{c.row.original.book.title}</span>
            <span className="block text-xs text-muted-foreground">{formatDate(c.row.original.reservation.createdAt)} reserved</span>
          </span>
        </div>
      ),
    }),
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
    col.display({ id: "hold", header: "Hold", cell: (c) => <HoldBadge p={c.row.original} /> }),
    col.display({
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: (c) => (
        <div className="flex justify-end gap-2">
          <Button size="sm" onClick={() => handOver(c.row.original)}>
            <ScanLine /> {verified?.user.id === c.row.original.member.id ? "Hand over" : "Scan and hand over"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => release(c.row.original)}>
            <X /> Release
          </Button>
        </div>
      ),
    }),
  ];

  return (
    <div className="space-y-8">
      <Card>
        <CardHeader>
          <CardTitle>Issue a book at the desk</CardTitle>
          <CardDescription>For students who walk up without a reservation. Scan their library card first; limits, fines and suspensions are checked for you.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {verified ? (
            <VerifiedMember v={verified} onChange={() => setIntent({ kind: "identify" })} />
          ) : (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">No student at the desk yet. Scan the library card to begin.</p>
              <Button onClick={() => setIntent({ kind: "identify" })}>
                <ScanLine /> Scan library card
              </Button>
            </div>
          )}

          {verified && (
            <div className="max-w-xl space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="issue-barcode">Scan the copy&apos;s barcode</Label>
                <div className="flex gap-2">
                  <Input
                    id="issue-barcode"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void lookupBarcode())}
                    placeholder="MIT-0001234"
                    autoComplete="off"
                    className="font-mono"
                  />
                  <Button type="button" variant="outline" onClick={lookupBarcode} disabled={!barcode.trim()}>
                    Find copy
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">A barcode scanner types the number and presses Enter. Or pick the book below and the next free copy is used.</p>
              </div>
              <BookPicker id="issue-book" label="Book to issue" value={bookId} onChange={setBookId} />
              {scanned && <p className="text-sm text-muted-foreground">Issuing copy <span className="font-mono">{scanned}</span>.</p>}
              {eligibility && !eligibility.eligible && (
                <ul role="alert" className="space-y-1 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {eligibility.reasons.map((r) => (
                    <li key={r.code}>{r.message}</li>
                  ))}
                </ul>
              )}
              <Button onClick={issueWalkIn} disabled={!eligibility || !eligibility.eligible}>
                <BookOpenCheck /> Issue book
              </Button>
              {!bookId && <span className="ml-3 text-sm text-muted-foreground">Choose a book.</span>}
            </div>
          )}
        </CardContent>
      </Card>

      <section aria-labelledby="pickup-heading">
        <h2 id="pickup-heading" className="mb-1 text-xl font-semibold">
          Waiting for pickup
        </h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Members reserve online and collect here. Scan their library card, then hand the book over. Holds lapse after {plural(settings.holdWindowDays, "day")}.
        </p>
        {pickups.length === 0 ? (
          <EmptyState icon={PackageCheck} title="No books waiting" description="When a member reserves a book, it shows up here until they collect it." className="py-10" />
        ) : (
          <ResponsiveTable
            label="Books waiting for pickup"
            data={pickups}
            columns={columns}
            getRowId={(p) => p.reservation.id}
            renderCard={(p) => (
              <div className="flex gap-3 rounded-xl border bg-card p-3">
                <div className="w-12 shrink-0 self-start">
                  <BookCover book={p.book} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 font-display font-semibold leading-snug">{p.book.title}</p>
                  <p className="mt-0.5 truncate text-sm">{p.member.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{memberLine(p.member)}</p>
                  <div className="mt-2">
                    <HoldBadge p={p} />
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" onClick={() => handOver(p)}>
                      <PackageCheck /> Hand over
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => release(p)}>
                      <X /> Release
                    </Button>
                  </div>
                </div>
              </div>
            )}
          />
        )}
      </section>

      <CardScannerDialog
        open={intent !== null}
        onOpenChange={(o) => !o && setIntent(null)}
        title={intent?.kind === "handover" ? `Scan ${intent.pickup.member.name}'s card` : "Scan the library card"}
        description={intent?.kind === "handover" ? `Confirm the student before handing over "${intent.pickup.book.title}".` : undefined}
        onResult={handleScan}
      />
    </div>
  );
}
