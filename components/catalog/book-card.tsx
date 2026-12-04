"use client";

import { Bookmark } from "lucide-react";
import { AvailabilityBadge } from "@/components/catalog/availability-badge";
import { BookCover } from "@/components/shared/book-cover";
import { Stars } from "@/components/shared/star-rating";
import { cn } from "@/lib/utils";
import type { BookWithMeta } from "@/types/library";

interface BookCardProps {
  book: BookWithMeta;
  saved?: boolean;
  onOpen: (id: string) => void;
}

/** Grid tile. The whole tile is one button that opens the details dialog / drawer. */
export function BookCard({ book, saved, onOpen }: BookCardProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen(book.id)}
      className="group flex h-full w-full flex-col rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="relative mb-3">
        <BookCover book={book} />
        {saved && (
          <span className="absolute -top-1 right-2 text-primary" title="On your Want to Read list">
            <Bookmark className="h-6 w-6 fill-current drop-shadow" aria-label="Saved to Want to Read" />
          </span>
        )}
      </div>
      <p className="line-clamp-2 font-display text-[0.95rem] font-semibold leading-snug">{book.title}</p>
      <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{book.author.split(",")[0]}</p>
      <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Stars value={book.ratingAverage} size={12} />
        <span>{book.reviewCount > 0 ? book.ratingAverage.toFixed(1) : "No reviews"}</span>
      </div>
      <div className="mt-auto pt-3">
        <AvailabilityBadge book={book} className={cn("max-w-full truncate")} />
      </div>
    </button>
  );
}
