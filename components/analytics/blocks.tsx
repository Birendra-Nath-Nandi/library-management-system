"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Lightbulb, Minus } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatValue } from "@/lib/analytics/compute";
import type { Block, ChartBlock, InsightsBlock, Kpi, TableBlock } from "@/lib/analytics/types";
import { cn } from "@/lib/utils";

const COLORS = ["--viz-a", "--viz-b", "--viz-c", "--viz-d", "--viz-e"].map((v) => `hsl(var(${v}))`);
const AXIS = { fontSize: 12, fill: "hsl(var(--muted-foreground))" };
const color = (i: number) => COLORS[i % COLORS.length];

function Tip({ active, payload, label, format }: { active?: boolean; payload?: { name?: string; value?: number; color?: string }[]; label?: string; format?: ChartBlock["format"] }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      {label && <p className="mb-1 font-semibold text-popover-foreground">{label}</p>}
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-muted-foreground">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden="true" />
          {p.name}: <span className="font-semibold tabular-nums text-popover-foreground">{formatValue(p.value, format)}</span>
        </p>
      ))}
    </div>
  );
}

/* ---------- KPI strip ---------- */
export function KpiStrip({ kpis }: { kpis: Kpi[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
      {kpis.map((k) => {
        const d = k.delta;
        const good = d === null || d === undefined || !k.good || k.good === "none" ? null : (k.good === "up") === d >= 0;
        return (
          <Card key={k.label} className="p-3.5 sm:p-4">
            <p className="text-xs font-medium text-muted-foreground sm:text-sm">{k.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">{k.value}</p>
            <div className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              {d !== null && d !== undefined && (
                <span className={cn("inline-flex items-center gap-0.5 font-medium tabular-nums", good === true && "text-emerald-700 dark:text-emerald-400", good === false && "text-red-700 dark:text-red-400")}>
                  {Math.abs(d) < 0.5 ? <Minus className="h-3 w-3" aria-hidden="true" /> : d > 0 ? <ArrowUp className="h-3 w-3" aria-hidden="true" /> : <ArrowDown className="h-3 w-3" aria-hidden="true" />}
                  {Math.abs(Math.round(d))}%
                  <span className="sr-only"> compared with the previous period</span>
                </span>
              )}
              {k.hint && <span>{k.hint}</span>}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

/* ---------- charts ---------- */
function Frame({ block, children, height = 280 }: { block: ChartBlock; children: React.ReactNode; height?: number }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{block.title}</CardTitle>
        {block.description && <CardDescription>{block.description}</CardDescription>}
      </CardHeader>
      <CardContent>
        <div style={{ height }} role="img" aria-label={`${block.title}. The same numbers are in the table export.`}>
          {children}
        </div>
      </CardContent>
    </Card>
  );
}

function Heatmap({ block }: { block: ChartBlock }) {
  const max = Math.max(0.0001, ...block.data.flatMap((r) => block.series.map((s) => Number(r[s.key]) || 0)));
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{block.title}</CardTitle>
        {block.description && <CardDescription>{block.description}</CardDescription>}
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] border-separate border-spacing-1 text-xs">
            <thead>
              <tr>
                <th className="w-14" />
                {block.series.map((s) => <th key={s.key} className="px-1 pb-1 text-center font-medium text-muted-foreground">{s.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {block.data.map((r) => (
                <tr key={String(r[block.xKey])}>
                  <th scope="row" className="pr-2 text-left font-medium text-muted-foreground">{String(r[block.xKey])}</th>
                  {block.series.map((s) => {
                    const v = Number(r[s.key]) || 0;
                    const t = v / max;
                    return (
                      <td key={s.key} className="rounded text-center tabular-nums" style={{ background: `color-mix(in srgb, hsl(var(--viz-b)) ${Math.round(t * 85 + 6)}%, transparent)`, color: t > 0.55 ? "hsl(var(--background))" : "hsl(var(--foreground))", height: 34 }}>
                        {formatValue(v, block.format)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export function ChartView({ block }: { block: ChartBlock }) {
  const many = block.data.length > 12;
  if (block.kind === "heatmap") return <Heatmap block={block} />;
  if (block.data.length === 0 || block.data.every((r) => block.series.every((s) => !Number(r[s.key])))) {
    return <Frame block={block} height={120}><p className="flex h-full items-center justify-center text-sm text-muted-foreground">Nothing to show for these filters.</p></Frame>;
  }
  const f = block.format;
  const legend = block.series.length > 1 ? <Legend wrapperStyle={{ fontSize: 12 }} /> : null;
  if (block.kind === "donut") {
    const key = block.series[0].key;
    return (
      <Frame block={block}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie isAnimationActive={false} data={block.data} dataKey={key} nameKey={block.xKey} innerRadius="52%" outerRadius="82%" paddingAngle={2} stroke="hsl(var(--card))">
              {block.data.map((_, i) => <Cell key={i} fill={color(i)} />)}
            </Pie>
            <Tooltip content={<Tip format={f} />} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
          </PieChart>
        </ResponsiveContainer>
      </Frame>
    );
  }
  if (block.kind === "hbar") {
    const h = Math.max(220, block.data.length * 28 + 30);
    return (
      <Frame block={block} height={h}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={block.data} layout="vertical" margin={{ left: 4, right: 24 }}>
            <CartesianGrid horizontal={false} stroke="hsl(var(--border))" />
            <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v) => formatValue(v, f)} />
            <YAxis type="category" dataKey={block.xKey} tick={AXIS} tickLine={false} axisLine={false} width={150} interval={0} />
            <Tooltip content={<Tip format={f} />} cursor={{ fill: "hsl(var(--muted))" }} />
            {block.series.map((s, i) => <Bar isAnimationActive={false} key={s.key} dataKey={s.key} name={s.label} fill={color(i)} radius={[0, 3, 3, 0]} />)}
          </BarChart>
        </ResponsiveContainer>
      </Frame>
    );
  }
  if (block.kind === "line") {
    return (
      <Frame block={block}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={block.data} margin={{ left: -8, right: 12, top: 8 }}>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
            <XAxis dataKey={block.xKey} tick={AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} width={48} domain={block.reference ? [0, Math.max(block.reference.value * 1.1, 1)] : undefined} tickFormatter={(v) => formatValue(v, f)} />
            <Tooltip content={<Tip format={f} />} />
            {legend}
            {block.reference && <ReferenceLine y={block.reference.value} stroke="hsl(var(--destructive))" strokeDasharray="5 4" label={{ value: block.reference.label, position: "insideTopRight", fill: "hsl(var(--destructive))", fontSize: 12 }} />}
            {block.series.map((s, i) => <Line isAnimationActive={false} key={s.key} type="linear" dataKey={s.key} name={s.label} stroke={color(i)} strokeWidth={2.25} dot={block.data.length <= 31 ? { r: 2.5 } : false} activeDot={{ r: 4 }} />)}
          </LineChart>
        </ResponsiveContainer>
      </Frame>
    );
  }
  const stacked = block.kind === "stacked";
  return (
    <Frame block={block}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={block.data} margin={{ left: -8, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey={block.xKey} tick={AXIS} tickLine={false} axisLine={false} interval={many ? "preserveStartEnd" : 0} minTickGap={16} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={48} tickFormatter={(v) => formatValue(v, f)} />
          <Tooltip content={<Tip format={f} />} cursor={{ fill: "hsl(var(--muted))" }} />
          {legend}
          {block.series.map((s, i) => <Bar isAnimationActive={false} key={s.key} dataKey={s.key} name={s.label} fill={color(i)} stackId={stacked ? "s" : undefined} radius={stacked ? 0 : [3, 3, 0, 0]} maxBarSize={44} />)}
        </BarChart>
      </ResponsiveContainer>
    </Frame>
  );
}

/* ---------- tables ---------- */
export function TableView({ block }: { block: TableBlock }) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const rows = useMemo(() => {
    if (!sort) return block.rows;
    return [...block.rows].sort((a, b) => {
      const x = a[sort.key], y = b[sort.key];
      if (typeof x === "number" && typeof y === "number") return (x - y) * sort.dir;
      return String(x ?? "").localeCompare(String(y ?? "")) * sort.dir;
    });
  }, [block.rows, sort]);
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{block.title}</CardTitle>
        {block.description && <CardDescription>{block.description}</CardDescription>}
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full min-w-max text-sm">
            <thead className="bg-muted/60">
              <tr>
                {block.columns.map((c) => {
                  const on = sort?.key === c.key;
                  return (
                    <th key={c.key} scope="col" aria-sort={on ? (sort!.dir === 1 ? "ascending" : "descending") : "none"} className={cn("px-3 py-2 font-medium", c.align === "right" ? "text-right" : "text-left")}>
                      <button type="button" className={cn("inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", c.align === "right" && "flex-row-reverse")} onClick={() => setSort(on && sort!.dir === -1 ? null : { key: c.key, dir: on ? -1 : 1 })}>
                        {c.label}
                        {on ? (sort!.dir === 1 ? <ArrowUp className="h-3 w-3" aria-hidden="true" /> : <ArrowDown className="h-3 w-3" aria-hidden="true" />) : <ArrowUpDown className="h-3 w-3 opacity-40" aria-hidden="true" />}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={block.columns.length} className="px-3 py-6 text-center text-muted-foreground">Nothing to show for these filters.</td></tr>}
              {rows.map((r, i) => (
                <tr key={i} className="border-t">
                  {block.columns.map((c) => (
                    <td key={c.key} className={cn("px-3 py-2 tabular-nums", c.align === "right" ? "text-right" : "max-w-[22rem] text-left")}>
                      {formatValue(r[c.key] as never, c.format)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {block.note && <p className="mt-2 text-xs text-muted-foreground">{block.note}</p>}
      </CardContent>
    </Card>
  );
}

export function InsightsView({ block }: { block: InsightsBlock }) {
  if (!block.items.length) return null;
  return (
    <Card className="border-primary/25 bg-primary/[0.04]">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Lightbulb className="h-4 w-4 text-primary" aria-hidden="true" /> {block.title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-2 text-sm md:grid-cols-2">
          {block.items.map((t) => <li key={t} className="leading-relaxed">{t}</li>)}
        </ul>
      </CardContent>
    </Card>
  );
}

export function BlockView({ block }: { block: Block }) {
  if (block.type === "chart") return <ChartView block={block} />;
  if (block.type === "table") return <TableView block={block} />;
  return <InsightsView block={block} />;
}
