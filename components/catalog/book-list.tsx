"use client";

import { useMemo } from "react";
import { createColumnHelper } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, Bookmark } from "lucide-react";
import { AvailabilityBadge } from "@/components/catalog/availability-badge";
import { BookCover } from "@/components/shared/book-cover";
import { ResponsiveTable } from "@/components/shared/responsive-table";
import { Stars } from "@/components/shared/star-rating";
import type { BookWithMeta, CatalogSortKey } from "@/types/library";

interface BookListProps {
  books: BookWithMeta[];
  savedIds: Set<string>;
  sort: CatalogSortKey;
  onSortChange: (sort: CatalogSortKey) => void;
  onOpen: (id: string) => void;
}

const col = createColumnHelper<BookWithMeta>();

/** Header button that drives the same sort state as the toolbar's Sort menu. */
function SortHeader({
  label,
  asc,
  desc,
  sort,
  onSortChange,
}: {
  label: string;
  asc?: CatalogSortKey;
  desc?: CatalogSortKey;
  sort: CatalogSortKey;
  onSortChange: (s: CatalogSortKey) => void;
}) {
  const direction = sort === asc ? "asc" : sort === desc ? "desc" : null;
  const next = direction === "asc" && desc ? desc : (asc ?? desc)!;
  const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <button
      type="button"
      onClick={() => onSortChange(direction && !desc && !asc ? "relevance" : next)}
      className="-ml-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`Sort by ${label}`}
    >
      {label}
      <Icon className="h-3 w-3" aria-hidden="true" />
    </button>
  );
}

function BookRowCard({ book, saved, onOpen }: { book: BookWithMeta; saved: boolean; onOpen: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(book.id)}
      className="flex w-full gap-3 rounded-xl border bg-card p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="w-16 shrink-0">
        <BookCover book={book} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="line-clamp-2 font-display text-base font-semibold leading-snug">{book.title}</p>
          {saved && <Bookmark className="h-4 w-4 shrink-0 fill-primary text-primary" aria-label="Saved to Want to Read" />}
        </div>
        <p className="mt-0.5 truncate text-sm text-muted-foreground">{book.author.split(",")[0]}</p>
        <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
          <Stars value={book.ratingAverage} size={12} />
          <span>{book.genre}</span>
          {book.publicationYear > 0 && <span>{book.publicationYear}</span>}
        </div>
        <AvailabilityBadge book={book} className="mt-2" />
      </div>
    </button>
  );
}

export function BookList({ books, savedIds, sort, onSortChange, onOpen }: BookListProps) {
  const columns = useMemo(
    () => [
      col.accessor("title", {
        header: () => <SortHeader label="Title" asc="title-asc" desc="title-desc" sort={sort} onSortChange={onSortChange} />,
        size: undefined,
        cell: (c) => {
          const b = c.row.original;
          return (
            <div className="flex items-center gap-3">
              <div className="w-10 shrink-0">
                <BookCover book={b} />
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 truncate font-display text-[0.95rem] font-semibold">
                  <span className="truncate">{b.title}</span>
                  {savedIds.has(b.id) && <Bookmark className="h-3.5 w-3.5 shrink-0 fill-primary text-primary" aria-label="Saved to Want to Read" />}
                </p>
                <p className="truncate text-xs text-muted-foreground">{b.author.split(",")[0]}</p>
              </div>
            </div>
          );
        },
      }),
      col.accessor("genre", { size: 120, header: "Genre", cell: (c) => <span className="text-muted-foreground">{c.getValue()}</span> }),
      col.accessor("publicationYear", {
        size: 90,
        header: () => <SortHeader label="Year" asc="year-asc" desc="year-desc" sort={sort} onSortChange={onSortChange} />,
        cell: (c) => <span className="tabular-nums">{c.getValue() > 0 ? c.getValue() : "–"}</span>,
      }),
      col.accessor("ratingAverage", {
        size: 140,
        header: () => <SortHeader label="Rating" desc="rating-desc" sort={sort} onSortChange={onSortChange} />,
        cell: (c) => (
          <div className="flex items-center gap-1.5">
            <Stars value={c.getValue()} size={13} />
            <span className="text-xs text-muted-foreground">{c.row.original.reviewCount > 0 ? c.getValue().toFixed(1) : "–"}</span>
          </div>
        ),
      }),
      col.accessor("freeCopies", {
        size: 170,
        header: () => <SortHeader label="Availability" desc="availability-desc" sort={sort} onSortChange={onSortChange} />,
        cell: (c) => <AvailabilityBadge book={c.row.original} />,
      }),
    ],
    [sort, onSortChange, savedIds]
  );

  return (
    <ResponsiveTable
      label="Books in the catalog"
      minViewport={1360}
      fixedLayout
      data={books}
      columns={columns}
      getRowId={(b) => b.id}
      onRowClick={(b) => onOpen(b.id)}
      renderCard={(b) => <BookRowCard book={b} saved={savedIds.has(b.id)} onOpen={onOpen} />}
    />
  );
}
