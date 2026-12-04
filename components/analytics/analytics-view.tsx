"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, Loader2, Sheet } from "lucide-react";
import { toast } from "sonner";
import { BlockView, KpiStrip } from "@/components/analytics/blocks";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { DAY, dayStart, ymd } from "@/lib/analytics/compute";
import { downloadCsv, downloadPdf } from "@/lib/analytics/export";
import type { AnalyticsFilters, Report } from "@/lib/analytics/types";
import { cn } from "@/lib/utils";

type Preset = "30d" | "90d" | "sem" | "year" | "12m" | "all" | "custom";
const PRESETS: { id: Preset; label: string }[] = [
  { id: "30d", label: "Last 30 days" },
  { id: "90d", label: "Last 90 days" },
  { id: "sem", label: "This semester" },
  { id: "12m", label: "Last 12 months" },
  { id: "year", label: "This year" },
  { id: "all", label: "Everything" },
  { id: "custom", label: "Pick dates" },
];

function rangeFor(p: Exclude<Preset, "custom">, now = Date.now()): { from: string; to: string } {
  const today = dayStart(now);
  const d = new Date(now + 330 * 60_000);
  const y = d.getUTCFullYear(), m = d.getUTCMonth();
  const at = (yy: number, mm: number) => ymd(Date.UTC(yy, mm, 1) - 330 * 60_000);
  switch (p) {
    case "30d": return { from: ymd(today - 29 * DAY), to: ymd(today) };
    case "90d": return { from: ymd(today - 89 * DAY), to: ymd(today) };
    case "sem": return { from: m >= 6 ? at(y, 6) : at(y, 0), to: ymd(today) }; // odd semesters start in July, even in January
    case "12m": return { from: ymd(today - 364 * DAY), to: ymd(today) };
    case "year": return { from: at(y, 0), to: ymd(today) };
    case "all": return { from: ymd(today - 3 * 365 * DAY), to: ymd(today) };
  }
}

export function AnalyticsView() {
  const [preset, setPreset] = useState<Preset>("30d");
  const [range, setRange] = useState(() => rangeFor("30d"));
  const [dept, setDept] = useState("all");
  const [year, setYear] = useState("all");
  const [who, setWho] = useState<AnalyticsFilters["who"]>("all");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<string>("overview");
  const [busy, setBusy] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const sec = new URLSearchParams(window.location.search).get("section");
    if (sec) setTab(sec);
  }, []);

  const filters = useMemo(() => ({ ...range, dept, year: who === "faculty" ? "all" : year, who }), [range, dept, year, who]);

  useEffect(() => {
    if (filters.from > filters.to) { setError("The start date is after the end date."); return; }
    const id = ++seq.current;
    const ctl = new AbortController();
    setLoading(true);
    setError(null);
    const qs = new URLSearchParams(filters as unknown as Record<string, string>);
    fetch(`/api/analytics?${qs}`, { cache: "no-store", signal: ctl.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Could not load analytics.");
        if (id === seq.current) setReport(body as Report);
      })
      .catch((e: Error) => { if (e.name !== "AbortError" && id === seq.current) setError(e.message); })
      .finally(() => { if (id === seq.current) setLoading(false); });
    return () => ctl.abort();
  }, [filters]);

  const choose = (p: Preset) => {
    setPreset(p);
    if (p !== "custom") setRange(rangeFor(p));
  };

  const exportAs = useCallback(async (kind: "csv" | "pdf", section?: string) => {
    if (!report) return;
    setBusy(`${kind}${section ?? ""}`);
    try {
      if (kind === "csv") downloadCsv(report, section);
      else await downloadPdf(report, section);
      toast.success(kind === "csv" ? "CSV file saved." : "PDF saved.");
    } catch {
      toast.error("Could not create the file. Try again.");
    } finally {
      setBusy(null);
    }
  }, [report]);

  const active = report?.sections.find((s) => s.id === tab) ?? report?.sections[0];

  return (
    <>
      <PageHeader
        title="Analytics"
        description="How the library is used: borrowing, collection, demand, members, fines and the reading room."
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" disabled={!report || !!busy}>
                {busy ? <Loader2 className="animate-spin" /> : <Download />} Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>Whole report</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => exportAs("pdf")}><FileText /> PDF</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => exportAs("csv")}><Sheet /> CSV</DropdownMenuItem>
              {active && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Only {active.title}</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={() => exportAs("pdf", active.id)}><FileText /> PDF</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => exportAs("csv", active.id)}><Sheet /> CSV</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      {/* Filters */}
      <div className="sticky top-0 z-20 -mx-4 mb-5 border-b bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:-mx-6 md:px-6">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Period">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={preset === p.id}
              onClick={() => choose(p.id)}
              className={cn("h-9 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", preset === p.id ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground")}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {preset === "custom" && (
            <>
              <label className="flex items-center gap-1.5 text-sm text-muted-foreground">From
                <Input type="date" className="h-9 w-40" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} />
              </label>
              <label className="flex items-center gap-1.5 text-sm text-muted-foreground">To
                <Input type="date" className="h-9 w-40" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} />
              </label>
            </>
          )}
          <Select value={who} onValueChange={(v) => setWho(v as AnalyticsFilters["who"])}>
            <SelectTrigger className="h-9 w-44" aria-label="Who to include"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Everyone</SelectItem>
              <SelectItem value="students">Students only</SelectItem>
              <SelectItem value="faculty">Faculty and staff</SelectItem>
            </SelectContent>
          </Select>
          <Select value={dept} onValueChange={setDept}>
            <SelectTrigger className="h-9 w-40" aria-label="Branch"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All branches</SelectItem>
              {["CSE", "ECE", "EE", "ME", "CE"].map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={who === "faculty" ? "all" : year} onValueChange={setYear} disabled={who === "faculty"}>
            <SelectTrigger className="h-9 w-36" aria-label="Year of study"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All years</SelectItem>
              {[1, 2, 3, 4].map((y) => <SelectItem key={y} value={String(y)}>Year {y}</SelectItem>)}
            </SelectContent>
          </Select>
          <span className="inline-flex h-9 w-9 items-center justify-center" role="status" aria-label={loading ? "Loading" : undefined}>
            <Loader2 className={cn("h-4 w-4 animate-spin text-muted-foreground transition-opacity", loading ? "opacity-100" : "opacity-0")} aria-hidden="true" />
          </span>
        </div>
        {report && (
          <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">
            {report.rangeLabel}, {report.population.toLocaleString("en-IN")} members. Changes are compared with {report.previousLabel}.
          </p>
        )}
      </div>

      {error && <div role="alert" className="mb-4 rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</div>}

      {!report && !error && (
        <div className="space-y-4" aria-busy="true">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
          <Skeleton className="h-72" />
        </div>
      )}

      {report && (
        <div className={cn("transition-opacity", loading && "opacity-60")}>
          <div role="tablist" aria-label="Report sections" className="mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b">
            {report.sections.map((s) => (
              <button
                key={s.id}
                role="tab"
                aria-selected={active?.id === s.id}
                type="button"
                onClick={() => setTab(s.id)}
                className={cn("-mb-px shrink-0 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", active?.id === s.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
              >
                {s.title}
              </button>
            ))}
          </div>
          {active && (
            <div className="space-y-5" role="tabpanel">
              <p className="max-w-prose text-sm text-muted-foreground">{active.summary}</p>
              <KpiStrip kpis={active.kpis} />
              <div className="grid gap-4 lg:grid-cols-2">
                {active.blocks.map((b) => (
                  <div key={b.id} className={cn("min-w-0", (b.type === "table" || b.type === "insights" || (b.type === "chart" && (b.kind === "heatmap" || b.series.length > 3 || b.data.length > 20))) && "lg:col-span-2")}>
                    <BlockView block={b} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
