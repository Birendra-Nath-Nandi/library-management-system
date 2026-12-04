/** Shapes shared by the analytics engine, the API, the page, and the CSV / PDF exports. */

export type Format = "int" | "dec1" | "money" | "pct" | "text" | "date";
export type Cell = string | number | null;
export type Row = Record<string, Cell>;

export interface Kpi {
  label: string;
  value: string;
  hint?: string;
  /** Change against the previous period of the same length, in percent (null when there is nothing to compare) */
  delta?: number | null;
  /** For delta colouring: is "up" good, bad or neutral? */
  good?: "up" | "down" | "none";
}

export interface SeriesDef {
  key: string;
  label: string;
}

export interface ChartBlock {
  type: "chart";
  id: string;
  title: string;
  description?: string;
  kind: "bar" | "hbar" | "line" | "stacked" | "donut" | "heatmap";
  xKey: string;
  xLabel?: string;
  series: SeriesDef[];
  data: Row[];
  format?: Format;
  /** Draws a horizontal reference line (for example the 150 reading-room seats) */
  reference?: { value: number; label: string };
}

export interface TableColumn {
  key: string;
  label: string;
  format?: Format;
  align?: "left" | "right";
}

export interface TableBlock {
  type: "table";
  id: string;
  title: string;
  description?: string;
  columns: TableColumn[];
  rows: Row[];
  note?: string;
}

export interface InsightsBlock {
  type: "insights";
  id: string;
  title: string;
  items: string[];
}

export type Block = ChartBlock | TableBlock | InsightsBlock;

export interface Section {
  id: SectionId;
  title: string;
  summary: string;
  kpis: Kpi[];
  blocks: Block[];
}

export const SECTION_IDS = ["overview", "circulation", "collection", "demand", "members", "fines", "room", "departments"] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export interface AnalyticsFilters {
  /** Inclusive dates, yyyy-mm-dd in the library's time zone */
  from: string;
  to: string;
  dept: string; // "all" or a department code
  year: string; // "all" or "1".."4" (students only)
  who: "all" | "students" | "faculty";
}

export interface Report {
  generatedAt: string;
  filters: AnalyticsFilters;
  rangeLabel: string;
  previousLabel: string;
  /** How many members the filters cover */
  population: number;
  sections: Section[];
}

/* ---- raw rows the engine works from (all times are epoch milliseconds) ---- */
export interface AUser {
  id: string;
  name: string;
  tier: "Student" | "Faculty" | "Staff";
  dept: string | null;
  semester: number | null;
  status: "active" | "suspended" | "alumni" | "left";
  gender: "male" | "female";
  roll: string;
  joinedAt: number;
  leftAt: number | null;
  lateral: boolean;
  /** Year the student joined (first year, or second year for lateral entry); null for faculty */
  adm: number | null;
}
export interface ABook {
  id: string;
  title: string;
  material: "text" | "book_bank" | "reference" | "question_paper" | "departmental";
  subject: string;
  total: number;
  available: number;
  createdAt: number;
  lost: number;
  damaged: number;
}
export interface ALoan { id: string; bookId: string; userId: string; issued: number; due: number; returned: number | null; renewals: number }
export interface AFine { id: string; userId: string; amount: number; original: number; days: number; status: "pending" | "paid" | "waived"; created: number; resolved: number | null }
export interface ARes { id: string; bookId: string; userId: string; created: number; status: "waiting" | "ready" | "fulfilled" | "cancelled" | "expired"; notified: number | null; resolved: number | null }
export interface AWish { userId: string; bookId: string; added: number }
export interface AVisit { userId: string; entered: number; left: number | null }

export interface AnalyticsInput {
  now: number;
  users: AUser[];
  books: ABook[];
  loans: ALoan[];
  fines: AFine[];
  reservations: ARes[];
  wishlist: AWish[];
  visits: AVisit[];
  seats: number;
}
