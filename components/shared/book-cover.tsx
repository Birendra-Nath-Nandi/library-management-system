"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import type { Book } from "@/types/library";

/** Cloth-binding colours used when a cover image is missing or fails to load. */
const BINDINGS = [
  { bg: "#782032", fg: "#f6efe0" },
  { bg: "#24493f", fg: "#eef3ea" },
  { bg: "#27345a", fg: "#e9ecf6" },
  { bg: "#9a6b1f", fg: "#fff6e3" },
  { bg: "#4a2d5c", fg: "#f3eaf7" },
  { bg: "#3b4252", fg: "#eceff4" },
];

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

type CoverBook = Pick<Book, "title" | "author" | "coverUrl">;

/**
 * 2:3 book cover with graceful fallback: while loading it shows a neutral block, and if the image
 * is missing, blocked or a 1x1 placeholder it switches to a bound-book style title cover.
 */
export function BookCover({ book, className, priority = false }: { book: CoverBook; className?: string; priority?: boolean }) {
  const [state, setState] = useState<"loading" | "ok" | "failed">(book.coverUrl ? "loading" : "failed");
  const binding = BINDINGS[hash(book.title) % BINDINGS.length];

  return (
    <div
      className={cn("relative aspect-[2/3] w-full overflow-hidden rounded-[3px] bg-muted shadow-[0_1px_2px_rgba(0,0,0,0.25),inset_3px_0_0_rgba(0,0,0,0.12)]", className)}
    >
      {state !== "failed" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={book.coverUrl}
          alt={`Cover of ${book.title}`}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          onLoad={(e) => setState(e.currentTarget.naturalWidth <= 1 ? "failed" : "ok")}
          onError={() => setState("failed")}
          className={cn("h-full w-full object-cover transition-opacity", state === "ok" ? "opacity-100" : "opacity-0")}
        />
      )}
      {state === "failed" && (
        <div
          role="img"
          aria-label={`Cover of ${book.title} by ${book.author}`}
          className="flex h-full w-full flex-col justify-between p-[9%] text-left [container-type:inline-size]"
          style={{ background: binding.bg, color: binding.fg }}
        >
          <span className="block h-[2px] w-1/3 rounded-full opacity-60" style={{ background: binding.fg }} />
          <span className="font-display text-[clamp(0.5rem,5.2cqw,1.25rem)] font-semibold leading-tight line-clamp-5">
            {book.title}
          </span>
          <span className="line-clamp-2 text-[clamp(0.4rem,3.4cqw,0.8rem)] opacity-80">{book.author.split(",")[0]}</span>
        </div>
      )}
    </div>
  );
}
