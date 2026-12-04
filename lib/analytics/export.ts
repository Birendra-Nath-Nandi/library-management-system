/**
 * lib/analytics/export.ts
 * Turns a report into a CSV file or a PDF. The PDF library loads only when someone asks for a PDF.
 */
import { formatValue } from "@/lib/analytics/compute";
import type { Block, ChartBlock, Report, Section, TableBlock } from "@/lib/analytics/types";

const FOCUS: Record<string, string> = { all: "All members", students: "Students", faculty: "Faculty and staff" };
export const filterSummary = (r: Report) => {
  const f = r.filters;
  return [r.rangeLabel, f.dept === "all" ? "All branches" : f.dept, f.year === "all" ? "All years" : `Year ${f.year}`, FOCUS[f.who]].join("  |  ");
};
const fileStem = (r: Report, part?: string) => `mit-library-analytics-${r.filters.from}-to-${r.filters.to}${part ? `-${part}` : ""}`;

/** Chart data as a plain table: first column is the x value, then one column per series. */
function chartAsTable(c: ChartBlock): { head: string[]; body: string[][] } {
  const head = [c.xLabel ?? "", ...c.series.map((s) => s.label)];
  return { head, body: c.data.map((row) => [String(row[c.xKey] ?? ""), ...c.series.map((s) => formatValue(row[s.key] as number, c.format))]) };
}
function blockTable(b: Block): { title: string; head: string[]; body: string[][] } | null {
  if (b.type === "table") return { title: b.title, head: b.columns.map((c) => c.label), body: b.rows.map((r) => b.columns.map((c) => formatValue(r[c.key] as never, c.format))) };
  if (b.type === "chart") { const t = chartAsTable(b); return { title: b.title, ...t }; }
  return null;
}

const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const line = (cells: string[]) => cells.map(esc).join(",");

export function reportToCsv(report: Report, sections: Section[] = report.sections): string {
  const out: string[] = [line(["MIT Central Library analytics"]), line([filterSummary(report)]), line([`Generated ${report.generatedAt}`]), ""];
  for (const s of sections) {
    out.push(line([s.title.toUpperCase()]), line([s.summary]));
    for (const k of s.kpis) out.push(line([k.label, k.value, k.hint ?? ""]));
    out.push("");
    for (const b of s.blocks) {
      if (b.type === "insights") { out.push(line([b.title]), ...b.items.map((i) => line([i])), ""); continue; }
      const t = blockTable(b);
      if (!t) continue;
      out.push(line([t.title]), line(t.head), ...t.body.map(line), "");
    }
  }
  return "﻿" + out.join("\r\n");
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function downloadCsv(report: Report, sectionId?: string) {
  const sections = sectionId ? report.sections.filter((s) => s.id === sectionId) : report.sections;
  save(new Blob([reportToCsv(report, sections)], { type: "text/csv;charset=utf-8" }), `${fileStem(report, sectionId)}.csv`);
}

/* ---------------- PDF ---------------- */
const INK: [number, number, number] = [28, 30, 36];
const MUTED: [number, number, number] = [100, 106, 118];
const ACCENT: [number, number, number] = [160, 40, 62];
const BLUE: [number, number, number] = [46, 112, 176];
const PALETTE: [number, number, number][] = [ACCENT, BLUE, [30, 110, 90], [190, 120, 20], [120, 80, 170]];

export async function downloadPdf(report: Report, sectionId?: string) {
  const [{ jsPDF }, autoTableMod] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const autoTable = autoTableMod.default;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 40;
  let y = M;
  const sections = sectionId ? report.sections.filter((s) => s.id === sectionId) : report.sections;
  const ensure = (h: number) => { if (y + h > H - M - 14) { doc.addPage(); y = M; } };
  const text = (s: string, size: number, color = INK, style: "normal" | "bold" = "normal") => { doc.setFont("helvetica", style); doc.setFontSize(size); doc.setTextColor(...color); };

  // Cover block
  text("MIT Central Library", 11, MUTED, "bold"); doc.text("MIT Central Library", M, y); y += 24;
  text("Library analytics report", 22, INK, "bold"); doc.text("Library analytics report", M, y); y += 20;
  text(filterSummary(report), 9.5, MUTED); doc.text(doc.splitTextToSize(filterSummary(report), W - 2 * M), M, y); y += 14;
  text(`Compared with ${report.previousLabel}. ${report.population.toLocaleString("en-IN")} members covered. Generated ${new Date(report.generatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}.`, 8.5, MUTED);
  const gen = doc.splitTextToSize(`Compared with ${report.previousLabel}. ${report.population.toLocaleString("en-IN")} members covered. Generated ${new Date(report.generatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}.`, W - 2 * M);
  doc.text(gen, M, y); y += gen.length * 11 + 12;

  const drawChart = (c: ChartBlock) => {
    const h = 150;
    ensure(h + 36);
    text(c.title, 10.5, INK, "bold"); doc.text(c.title, M, y); y += 6;
    if (c.description) { text(c.description, 8, MUTED); doc.text(c.description, M, y + 8); y += 10; }
    y += 8;
    const left = M + 34, right = W - M, top = y, bottom = y + h - 28, pw = right - left, ph = bottom - top;
    const n = c.data.length;
    if (c.kind === "donut" || c.kind === "heatmap" || c.kind === "stacked" || n === 0) { y -= 0; return false; }
    const vals = c.data.flatMap((r) => c.series.map((s) => Number(r[s.key]) || 0));
    const max = Math.max(1, ...vals) * 1.08;
    doc.setDrawColor(225, 227, 232); doc.setLineWidth(0.5);
    for (let i = 0; i <= 4; i++) {
      const gy = bottom - (ph * i) / 4;
      doc.line(left, gy, right, gy);
      text(formatValue((max * i) / 4, c.format === "money" ? "money" : "int").replace(/\.\d+/, ""), 7, MUTED); doc.text(formatValue(Math.round((max * i) / 4), c.format === "pct" ? "int" : c.format === "dec1" ? "int" : c.format), left - 4, gy + 2.5, { align: "right" });
    }
    const slot = pw / n;
    const every = Math.ceil(n / Math.max(1, Math.floor(pw / 46)));
    if (c.kind === "line") {
      c.series.forEach((s, si) => {
        doc.setDrawColor(...PALETTE[si % 5]); doc.setLineWidth(1.4);
        c.data.forEach((r, i) => { if (i === 0) return; const px = left + slot * (i - 0.5), py = bottom - ph * ((Number(r[s.key]) || 0) / max); const qx = left + slot * (i - 1.5), qy = bottom - ph * ((Number(c.data[i - 1][s.key]) || 0) / max); doc.line(qx, qy, px, py); });
      });
    } else if (c.kind === "bar") {
      const bw = Math.min(26, (slot * 0.8) / c.series.length);
      c.data.forEach((r, i) => c.series.forEach((s, si) => {
        const v = Number(r[s.key]) || 0, bh = ph * (v / max);
        doc.setFillColor(...PALETTE[si % 5]);
        doc.rect(left + slot * i + slot / 2 - (bw * c.series.length) / 2 + si * bw, bottom - bh, bw - 1, bh, "F");
      }));
    } else if (c.kind === "hbar") {
      // horizontal bars are drawn as a ranked list instead (labels are long)
      return false;
    }
    text("", 7, MUTED);
    doc.setFontSize(7); doc.setTextColor(...MUTED);
    c.data.forEach((r, i) => { if (i % every === 0) doc.text(String(r[c.xKey]).slice(0, 12), left + slot * i + slot / 2, bottom + 11, { align: "center" }); });
    if (c.series.length > 1) c.series.forEach((s, si) => { doc.setFillColor(...PALETTE[si % 5]); doc.rect(left + si * 80, bottom + 17, 8, 8, "F"); doc.text(s.label, left + si * 80 + 12, bottom + 24); });
    y = bottom + 46;
    return true;
  };

  const drawTable = (title: string, head: string[], body: string[][], note?: string) => {
    ensure(60);
    text(title, 10.5, INK, "bold"); doc.text(title, M, y);
    autoTable(doc, {
      startY: y + 6, head: [head], body, margin: { left: M, right: M }, theme: "striped",
      styles: { font: "helvetica", fontSize: 7.5, cellPadding: 3, textColor: INK, overflow: "linebreak" },
      headStyles: { fillColor: [235, 237, 242], textColor: INK, fontStyle: "bold" }, alternateRowStyles: { fillColor: [249, 250, 252] },
      columnStyles: Object.fromEntries(head.map((_, i) => [i, { halign: i === 0 ? "left" : "right" }])) as never,
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
    if (note) { text(note, 7.5, MUTED); const l = doc.splitTextToSize(note, W - 2 * M); doc.text(l, M, y + 4); y += l.length * 9 + 4; }
    y += 10;
  };

  sections.forEach((s, idx) => {
    if (idx > 0 || y > H * 0.55) { doc.addPage(); y = M; }
    text(s.title, 16, ACCENT, "bold"); doc.text(s.title, M, y); y += 14;
    text(s.summary, 9, MUTED); const sm = doc.splitTextToSize(s.summary, W - 2 * M); doc.text(sm, M, y); y += sm.length * 11 + 6;
    // KPI strip as a compact table
    autoTable(doc, {
      startY: y, margin: { left: M, right: M }, theme: "grid", styles: { font: "helvetica", fontSize: 8, cellPadding: 4, textColor: INK, lineColor: [225, 227, 232] },
      head: [s.kpis.map((k) => k.label)], body: [s.kpis.map((k) => k.value), s.kpis.map((k) => k.delta !== undefined && k.delta !== null ? `${k.delta >= 0 ? "+" : ""}${Math.round(k.delta)}%` : k.hint ?? "")],
      headStyles: { fillColor: [245, 246, 249], textColor: MUTED, fontStyle: "normal", fontSize: 7 }, bodyStyles: { fontSize: 9 },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
    for (const b of s.blocks) {
      if (b.type === "insights") {
        ensure(30 + b.items.length * 12); text(b.title, 10.5, INK, "bold"); doc.text(b.title, M, y); y += 12;
        text("", 9, INK); doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...INK);
        for (const it of b.items) { const l = doc.splitTextToSize(it, W - 2 * M - 10); doc.text("-", M, y); doc.text(l, M + 10, y); y += l.length * 11 + 2; }
        y += 8; continue;
      }
      if (b.type === "chart") {
        const drawn = drawChart(b);
        if (!drawn) { y = y; const t = chartAsTable(b); const flip = b.kind === "hbar" || b.kind === "donut" || b.kind === "heatmap" || b.kind === "stacked"; if (flip) { /* title was written by drawChart */ } autoTable(doc, { startY: y + 4, head: [t.head], body: t.body, margin: { left: M, right: M }, theme: "striped", styles: { fontSize: 7.5, cellPadding: 2.5, textColor: INK }, headStyles: { fillColor: [235, 237, 242], textColor: INK }, columnStyles: Object.fromEntries(t.head.map((_, i) => [i, { halign: i === 0 ? "left" : "right" }])) as never }); y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14; }
        continue;
      }
      drawTable(b.title, b.columns.map((c) => c.label), b.rows.map((r) => b.columns.map((c) => formatValue(r[c.key] as never, c.format))), b.note);
    }
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
    doc.text("MIT Central Library, Bishnupur", M, H - 22);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 22, { align: "right" });
  }
  doc.save(`${fileStem(report, sectionId)}.pdf`);
}
export type { TableBlock };
