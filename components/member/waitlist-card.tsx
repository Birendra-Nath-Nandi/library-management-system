"use client";

import { useState } from "react";
import { Clock, X } from "lucide-react";
import { toast } from "sonner";
import { BookCover } from "@/components/shared/book-cover";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLibraryActions, type ReservationView } from "@/hooks/useLibrary";
import { formatDate, plural } from "@/lib/format";

export function WaitlistCard({ view, onOpenBook }: { view: ReservationView; onOpenBook: (bookId: string) => void }) {
  const actions = useLibraryActions();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const { reservation, book, estimate } = view;
  const ready = reservation.status === "ready";

  async function cancel() {
    const r = await actions.cancelReservation(reservation.id);
    if (r.ok) toast.success(r.message ?? "Reservation cancelled");
    else toast.error(r.error);
  }

  return (
    <article className="flex gap-4 rounded-xl border bg-card p-4" aria-label={book.title}>
      <button
        type="button"
        onClick={() => onOpenBook(book.id)}
        className="w-20 shrink-0 self-start rounded-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-24"
        aria-label={`Open details for ${book.title}`}
      >
        <BookCover book={book} />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <div className="min-w-0">
            <h3 className="line-clamp-2 font-display text-lg font-semibold leading-snug">{book.title}</h3>
            <p className="truncate text-sm text-muted-foreground">{book.author.split(",")[0]}</p>
          </div>
          {ready ? <Badge variant="success">Ready for pickup</Badge> : <Badge variant="secondary">#{estimate.position} in line</Badge>}
        </div>

        {ready ? (
          <p className="mt-3 flex items-start gap-2 text-sm">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>
              Set aside for you at the library desk
              {reservation.holdExpiresAt ? ` until ${formatDate(reservation.holdExpiresAt)}` : ""}. Show your digital card to collect it. After that it goes to the next member.
            </span>
          </p>
        ) : (
          <p className="mt-3 flex items-start gap-2 text-sm">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>
              {estimate.estimatedDays === null
                ? "Wait time unavailable."
                : estimate.estimatedDays === 0
                  ? "Estimated wait: any day now."
                  : `Estimated wait: about ${plural(estimate.estimatedDays, "day")}${estimate.estimatedDate ? ` (around ${formatDate(estimate.estimatedDate)})` : ""}.`}
            </span>
          </p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">{ready ? "Reserved" : "Joined the waitlist"} {formatDate(reservation.createdAt)}</p>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setConfirmCancel(true)}>
            <X /> {ready ? "Cancel reservation" : "Leave waitlist"}
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title={ready ? "Cancel this reservation?" : "Leave the waitlist?"}
        description={ready ? `"${book.title}" goes back on the shelf for the next member. You can reserve it again if a copy is free.` : `You will lose your place in line for "${book.title}". You can join again later, but you will go to the back.`}
        confirmLabel={ready ? "Cancel reservation" : "Leave waitlist"}
        cancelLabel={ready ? "Keep it" : "Stay in line"}
        destructive
        onConfirm={cancel}
      />
    </article>
  );
}
