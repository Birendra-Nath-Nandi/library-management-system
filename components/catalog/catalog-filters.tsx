"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { GENRES, MATERIALS, MATERIAL_LABELS, SUBJECTS, type Material, type Subject, type AvailabilityFilter, type CatalogFilters, type Genre } from "@/types/library";

interface FilterPanelProps {
  filters: CatalogFilters;
  onChange: (patch: Partial<CatalogFilters>) => void;
  onReset: () => void;
  genreCounts: Record<string, number>;
  years: { min: number; max: number };
  activeCount: number;
  idPrefix: string;
}

const AVAILABILITY: { value: AvailabilityFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "available", label: "Available" },
  { value: "unavailable", label: "Waitlist" },
];

export function FilterPanel({ filters, onChange, onReset, genreCounts, years, activeCount, idPrefix }: FilterPanelProps) {
  function toggleGenre(g: Genre, checked: boolean) {
    onChange({ genres: checked ? [...filters.genres, g] : filters.genres.filter((x) => x !== g) });
  }

  function parseYear(raw: string): number | null {
    if (raw.trim() === "") return null;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) ? n : null;
  }

  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Availability</legend>
        <div role="radiogroup" aria-label="Availability" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
          {AVAILABILITY.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={filters.availability === o.value}
              onClick={() => onChange({ availability: o.value })}
              className={cn(
                "rounded-md px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                filters.availability === o.value ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Kind of item</legend>
        <Select value={filters.material} onValueChange={(v) => onChange({ material: v as Material | "all" })}>
          <SelectTrigger aria-label="Kind of item">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All kinds</SelectItem>
            {MATERIALS.map((m) => (
              <SelectItem key={m} value={m}>
                {MATERIAL_LABELS[m]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Subject</legend>
        <Select value={filters.subject} onValueChange={(v) => onChange({ subject: v as Subject | "all" })}>
          <SelectTrigger aria-label="Subject">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All subjects</SelectItem>
            {SUBJECTS.map((x) => (
              <SelectItem key={x} value={x}>
                {x}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Genre</legend>
        <div className="space-y-2">
          {GENRES.filter((g) => (genreCounts[g] ?? 0) > 0 || filters.genres.includes(g)).map((g) => {
            const id = `${idPrefix}-genre-${g.replace(/\W+/g, "-")}`;
            return (
              <div key={g} className="flex items-center gap-2">
                <Checkbox id={id} checked={filters.genres.includes(g)} onCheckedChange={(c) => toggleGenre(g, c === true)} />
                <Label htmlFor={id} className="flex flex-1 cursor-pointer items-center justify-between font-normal">
                  {g}
                  <span className="text-xs text-muted-foreground">{genreCounts[g] ?? 0}</span>
                </Label>
              </div>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Publication year</legend>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label htmlFor={`${idPrefix}-from`} className="sr-only">
              From year
            </Label>
            <Input
              id={`${idPrefix}-from`}
              inputMode="numeric"
              placeholder={`From ${years.min}`}
              value={filters.yearFrom ?? ""}
              onChange={(e) => onChange({ yearFrom: parseYear(e.target.value) })}
            />
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-to`} className="sr-only">
              To year
            </Label>
            <Input
              id={`${idPrefix}-to`}
              inputMode="numeric"
              placeholder={`To ${years.max}`}
              value={filters.yearTo ?? ""}
              onChange={(e) => onChange({ yearTo: parseYear(e.target.value) })}
            />
          </div>
        </div>
      </fieldset>

      <div>
        <Label htmlFor={`${idPrefix}-rating`} className="mb-2 block text-sm font-semibold">
          Minimum rating
        </Label>
        <Select value={String(filters.minRating)} onValueChange={(v) => onChange({ minRating: Number(v) })}>
          <SelectTrigger id={`${idPrefix}-rating`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="0">Any rating</SelectItem>
            <SelectItem value="3">3 stars and up</SelectItem>
            <SelectItem value="4">4 stars and up</SelectItem>
            <SelectItem value="4.5">4.5 stars and up</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Button variant="outline" className="w-full" onClick={onReset} disabled={activeCount === 0}>
        Clear all filters
      </Button>
    </div>
  );
}
