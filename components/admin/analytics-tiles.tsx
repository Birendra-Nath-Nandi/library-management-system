"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { Report } from "@/lib/analytics/types";

const TILES = [
  { section: "circulation", kpi: "Books issued", title: "Books issued" },
  { section: "room", kpi: "Visits", title: "Reading-room visits" },
  { section: "demand", kpi: "Waiting-list requests", title: "Waiting-list requests" },
  { section: "fines", kpi: "Charged", title: "Fines charged" },
] as const;

/** Last-30-day headline numbers; each tile opens the matching Analytics section. */
export function AnalyticsTiles() {
  const [report, setReport] = useState<Report | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    fetch("/api/analytics", { cache: "no-store", signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setReport)
      .catch((e) => { if (e?.name !== "AbortError") setFailed(true); });
    return () => ctl.abort();
  }, []);
  return (
    <section aria-label="Last 30 days" className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">The last 30 days</h2>
          <p className="text-sm text-muted-foreground">Compared with the 30 days before. Select a number to see the full picture.</p>
        </div>
        <Button asChild variant="outline" size="sm"><Link href="/admin/analytics"><BarChart3 /> All analytics</Link></Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {TILES.map((t) => {
          const k = report?.sections.find((s) => s.id === t.section)?.kpis.find((x) => x.label === t.kpi);
          const d = k?.delta;
          return (
            <Link key={t.section} href={`/admin/analytics?section=${t.section}`} className="group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Card className="h-full p-3.5 transition-colors group-hover:border-primary/50 sm:p-4">
                <p className="text-xs font-medium text-muted-foreground sm:text-sm">{t.title}</p>
                {k ? <p className="mt-1 text-2xl font-semibold tabular-nums sm:text-3xl">{k.value}</p> : failed ? <p className="mt-2 text-sm text-muted-foreground">Not available</p> : <Skeleton className="mt-2 h-8 w-24" />}
                <p className="mt-1 flex min-h-5 items-center gap-1 text-xs text-muted-foreground">
                  {d !== null && d !== undefined && <span className="tabular-nums">{d >= 0 ? "Up" : "Down"} {Math.abs(Math.round(d))}%</span>}
                  <ArrowRight className="ml-auto h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </p>
              </Card>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
