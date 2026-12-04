"use client";

import { useCallback, useEffect, useState } from "react";

/** Reads one of the /api/extras feeds and lets the screen reload it after an action. */
export function useExtra<T>(what: string, query = "", enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);
  const reload = useCallback(async () => {
    if (!enabled) return;
    try {
      const r = await fetch(`/api/extras/${what}${query ? `?${query}` : ""}`, { cache: "no-store" });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? "Could not load.");
      setData(body as T);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load.");
    } finally {
      setLoading(false);
    }
  }, [what, query, enabled]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, loading, reload };
}
