"use client";

import { useCallback, useSyncExternalStore } from "react";

/** SSR-safe media query. Returns `false` on the server and first paint. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", notify);
      return () => mql.removeEventListener("change", notify);
    },
    [query]
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false
  );
}

/** Tailwind `md` and up (tablet and desktop). */
export const useIsDesktop = () => useMediaQuery("(min-width: 768px)");

/** Tailwind `lg` and up. Data tables need this much room once the sidebar takes its share. */
export const useIsWide = () => useMediaQuery("(min-width: 1024px)");
