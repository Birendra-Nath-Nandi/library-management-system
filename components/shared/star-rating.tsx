"use client";

import { useRef } from "react";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** Read-only stars with fractional fill, e.g. 4.3 */
export function Stars({ value, className, size = 14 }: { value: number; className?: string; size?: number }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} role="img" aria-label={value > 0 ? `Rated ${value.toFixed(1)} out of 5` : "Not rated yet"}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <Star className="absolute inset-0 text-muted-foreground/40" width={size} height={size} />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star className="fill-amber-500 text-amber-500" width={size} height={size} />
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** Accessible 1-5 star picker (radio group; arrow keys move the selection). */
export function StarInput({
  value,
  onChange,
  label = "Your rating",
}: {
  value: number;
  onChange: (n: number) => void;
  label?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: React.KeyboardEvent, i: number) {
    let next = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") next = Math.min(4, i + 1);
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = Math.max(0, i - 1);
    if (next >= 0) {
      e.preventDefault();
      onChange(next + 1);
      refs.current[next]?.focus();
    }
  }

  return (
    <div role="radiogroup" aria-label={label} className="inline-flex gap-1">
      {[1, 2, 3, 4, 5].map((n, i) => (
        <button
          key={n}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n === 1 ? "" : "s"}`}
          tabIndex={value === n || (value === 0 && n === 1) ? 0 : -1}
          onClick={() => onChange(n)}
          onKeyDown={(e) => onKeyDown(e, i)}
          className="rounded p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Star className={cn("h-7 w-7 transition-colors", n <= value ? "fill-amber-500 text-amber-500" : "text-muted-foreground/50")} />
        </button>
      ))}
    </div>
  );
}
