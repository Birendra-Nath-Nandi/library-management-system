"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/** Renders long lists a page at a time: the list resets to the first page when `resetKey` changes. */
export function usePaged<T>(items: T[], resetKey: unknown, size = 48) {
  const [shown, setShown] = useState(size);
  useEffect(() => setShown(size), [resetKey, size]);
  return { visible: items.slice(0, shown), more: Math.max(0, items.length - shown), showMore: () => setShown((n) => n + size), size };
}

export function ShowMore({ more, total, size, onClick }: { more: number; total: number; size: number; onClick: () => void }) {
  if (more <= 0) return null;
  return (
    <div className="mt-5 flex flex-col items-center gap-1.5">
      <Button variant="outline" onClick={onClick}>
        Show {Math.min(size, more)} more
      </Button>
      <p className="text-xs text-muted-foreground">
        Showing {(total - more).toLocaleString("en-IN")} of {total.toLocaleString("en-IN")}
      </p>
    </div>
  );
}
