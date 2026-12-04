"use client";

import { useMemo, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { COURSES, DEPARTMENTS, ordinal } from "@/lib/academics";

interface CoursePickerProps {
  value: string[];
  onChange: (codes: string[]) => void;
  idPrefix?: string;
}

/** Tick the courses a book is prescribed for. Leaving all unticked makes it out-of-course reading. */
export function CoursePicker({ value, onChange, idPrefix = "course" }: CoursePickerProps) {
  const [q, setQ] = useState("");
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const match = (c: (typeof COURSES)[number]) => !needle || `${c.title} ${c.code} ${c.departments.join(" ")}`.toLowerCase().includes(needle);
    // Papers taught to several branches (most first-year papers) sit in one shared group so each shows once
    const shared = COURSES.filter((c) => c.departments.length > 1 && match(c));
    return [
      { dept: { code: "SHARED", name: "Shared papers (several branches)" }, courses: shared },
      ...DEPARTMENTS.map((d) => ({ dept: d, courses: COURSES.filter((c) => c.departments.length === 1 && c.departments[0] === d.code && match(c)) })),
    ].filter((g) => g.courses.length > 0);
  }, [q]);

  const toggle = (code: string, on: boolean) => onChange(on ? [...value, code] : value.filter((c) => c !== code));

  return (
    <div className="rounded-lg border">
      <div className="border-b p-2">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search courses or departments"
          aria-label="Search courses"
          className="h-9"
        />
      </div>
      <div className="max-h-56 overflow-y-auto p-3">
        {groups.length === 0 && <p className="text-sm text-muted-foreground">No course matches that search.</p>}
        {groups.map((g) => (
          <fieldset key={g.dept.code} className="mb-3 last:mb-0">
            <legend className="mb-1.5 text-xs font-semibold text-muted-foreground">{g.dept.name}</legend>
            <div className="space-y-1.5">
              {g.courses.map((c) => {
                const id = `${idPrefix}-${c.code}`;
                return (
                  <div key={c.code} className="flex items-start gap-2">
                    <Checkbox id={id} className="mt-0.5" checked={value.includes(c.code)} onCheckedChange={(v) => toggle(c.code, v === true)} />
                    <label htmlFor={id} className="cursor-pointer text-sm leading-snug">
                      {c.title}
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        {c.code} · {ordinal(c.semester)} sem
                      </span>
                    </label>
                  </div>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>
      <p className="border-t px-3 py-2 text-xs text-muted-foreground">
        {value.length === 0 ? "No course selected: this is out-of-course reading." : `${value.length} selected`}
      </p>
    </div>
  );
}
