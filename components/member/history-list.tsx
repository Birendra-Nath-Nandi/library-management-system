"use client";

import { useMemo, useState } from "react";
import { createColumnHelper } from "@tanstack/react-table";
import { History, Star } from "lucide-react";
import { ReviewDialog } from "@/components/member/review-dialog";
import { BookCover } from "@/components/shared/book-cover";
import { EmptyState } from "@/components/shared/empty-state";
import { ResponsiveTable } from "@/components/shared/responsive-table";
import { Stars } from "@/components/shared/star-rating";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { HistoryView } from "@/hooks/useLibrary";
import { formatDate, formatMoney } from "@/lib/format";

const col = createColumnHelper<HistoryView>();

function FineBadge({ fine }: { fine: HistoryView["fine"] }) {
  if (!fine) return <span className="text-muted-foreground">None</span>;
  if (fine.status === "paid") return <Badge variant="success">{formatMoney(fine.amount)} paid</Badge>;
  if (fine.status === "waived") return <Badge variant="secondary">{formatMoney(fine.originalAmount)} waived</Badge>;
  return <Badge variant="destructive">{formatMoney(fine.amount)} due</Badge>;
}

export function HistoryList({ items, onOpenBook, onBrowse }: { items: HistoryView[]; onOpenBook: (id: string) => void; onBrowse: () => void }) {
  const [reviewing, setReviewing] = useState<HistoryView | null>(null);

  const columns = useMemo(
    () => [
      col.display({
        id: "book",
        header: "Book",
        size: 340,
        cell: (c) => {
          const { book } = c.row.original;
          return (
            <button type="button" onClick={() => onOpenBook(book.id)} className="flex w-[clamp(13rem,30vw,28rem)] items-center gap-3 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="block w-10 shrink-0">
                <BookCover book={book} />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-display text-[0.95rem] font-semibold">{book.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{book.author.split(",")[0]}</span>
              </span>
            </button>
          );
        },
      }),
      col.display({ id: "borrowed", header: "Borrowed", cell: (c) => <span className="whitespace-nowrap">{formatDate(c.row.original.loan.issuedAt)}</span> }),
      col.display({ id: "returned", header: "Returned", cell: (c) => <span className="whitespace-nowrap">{formatDate(c.row.original.loan.returnedAt!)}</span> }),
      col.display({ id: "fine", header: "Late fee", cell: (c) => <FineBadge fine={c.row.original.fine} /> }),
      col.display({
        id: "rating",
        header: "Your rating",
        cell: (c) => {
          const v = c.row.original;
          return (
            <div className="flex items-center gap-2">
              {v.review ? <Stars value={v.review.rating} size={14} /> : null}
              <Button size="sm" variant={v.review ? "ghost" : "outline"} onClick={() => setReviewing(v)}>
                <Star /> {v.review ? "Edit" : "Rate"}
              </Button>
            </div>
          );
        },
      }),
    ],
    [onOpenBook]
  );

  if (items.length === 0) {
    return (
      <EmptyState
        icon={History}
        title="Nothing returned yet"
        description="Books you have returned show up here, where you can rate and review them."
        action={{ label: "Browse the catalog", onClick: onBrowse }}
      />
    );
  }

  return (
    <>
      <ResponsiveTable
        label="Borrowing history"
        data={items}
        columns={columns}
        getRowId={(v) => v.loan.id}
        renderCard={(v) => (
          <div className="flex gap-3 rounded-xl border bg-card p-3">
            <button type="button" className="w-14 shrink-0 self-start" onClick={() => onOpenBook(v.book.id)} aria-label={`Open details for ${v.book.title}`}>
              <BookCover book={v.book} />
            </button>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 font-display text-base font-semibold leading-snug">{v.book.title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatDate(v.loan.issuedAt)} to {formatDate(v.loan.returnedAt!)}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <FineBadge fine={v.fine} />
                {v.review && <Stars value={v.review.rating} size={13} />}
              </div>
              <Button size="sm" variant="outline" className="mt-2" onClick={() => setReviewing(v)}>
                <Star /> {v.review ? "Edit review" : "Rate this book"}
              </Button>
            </div>
          </div>
        )}
      />
      <ReviewDialog book={reviewing?.book ?? null} existing={reviewing?.review ?? null} onOpenChange={(o) => !o && setReviewing(null)} />
    </>
  );
}
