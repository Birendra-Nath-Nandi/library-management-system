"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { AvailabilityBadge } from "@/components/catalog/availability-badge";
import { BookCover } from "@/components/shared/book-cover";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBooksWithMeta, useMembers } from "@/hooks/useLibrary";
import { getDepartment, ordinal } from "@/lib/academics";
import { initials } from "@/lib/utils";
import type { User } from "@/types/library";

export const memberLine = (u: User) =>
  [u.memberCode, u.department ? getDepartment(u.department)?.short : null, u.semester ? `${ordinal(u.semester)} sem` : null, u.rollNo || null].filter(Boolean).join(" · ");

interface PickerProps<T> {
  value: T | null;
  onChange: (id: string | null) => void;
  label: string;
  id: string;
}

/** Find a member by name, member ID, roll number or email. */
export function MemberPicker({ value, onChange, label, id, includeSuspended = true }: PickerProps<string> & { includeSuspended?: boolean }) {
  const members = useMembers();
  const [q, setQ] = useState("");
  const selected = members.find((m) => m.id === value) ?? null;
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    return members
      .filter((m) => (includeSuspended || m.status === "active") && `${m.name} ${m.memberCode} ${m.rollNo} ${m.email}`.toLowerCase().includes(needle))
      .slice(0, 5);
  }, [members, q, includeSuspended]);

  if (selected) {
    return (
      <div>
        <p className="mb-1.5 text-sm font-medium">{label}</p>
        <div className="flex items-center gap-3 rounded-lg border bg-card p-2.5">
          <Avatar className="h-9 w-9">
            <AvatarImage src={selected.avatarUrl} alt="" />
            <AvatarFallback>{initials(selected.name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{selected.name}</p>
            <p className="truncate text-xs text-muted-foreground">{memberLine(selected)}</p>
          </div>
          {selected.status === "suspended" && <Badge variant="destructive">Suspended</Badge>}
          <Button size="icon" variant="ghost" aria-label={`Choose a different ${label.toLowerCase()}`} onClick={() => onChange(null)}>
            <X />
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, member ID or roll number" autoComplete="off" className="pl-9" />
      </div>
      {q.trim() !== "" && (
        <ul className="mt-2 divide-y rounded-lg border bg-card" aria-label="Matching members">
          {results.length === 0 && <li className="px-3 py-2.5 text-sm text-muted-foreground">No member matches &ldquo;{q.trim()}&rdquo;.</li>}
          {results.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => {
                  onChange(m.id);
                  setQ("");
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
              >
                <Avatar className="h-8 w-8">
                  <AvatarImage src={m.avatarUrl} alt="" />
                  <AvatarFallback>{initials(m.name)}</AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{m.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{memberLine(m)}</span>
                </span>
                {m.status === "suspended" && <Badge variant="destructive">Suspended</Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Find a book by title, author, ISBN or course code. */
export function BookPicker({ value, onChange, label, id }: PickerProps<string>) {
  const books = useBooksWithMeta();
  const [q, setQ] = useState("");
  const selected = books.find((b) => b.id === value) ?? null;
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    return books
      .filter((b) => needle.split(/\s+/).every((t) => `${b.title} ${b.author} ${b.isbn} ${b.courseCodes.join(" ")}`.toLowerCase().includes(t)))
      .slice(0, 5);
  }, [books, q]);

  if (selected) {
    return (
      <div>
        <p className="mb-1.5 text-sm font-medium">{label}</p>
        <div className="flex items-center gap-3 rounded-lg border bg-card p-2.5">
          <span className="block w-9 shrink-0">
            <BookCover book={selected} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{selected.title}</p>
            <AvailabilityBadge book={selected} className="mt-1" />
          </div>
          <Button size="icon" variant="ghost" aria-label={`Choose a different ${label.toLowerCase()}`} onClick={() => onChange(null)}>
            <X />
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, author, ISBN or course code" autoComplete="off" className="pl-9" />
      </div>
      {q.trim() !== "" && (
        <ul className="mt-2 divide-y rounded-lg border bg-card" aria-label="Matching books">
          {results.length === 0 && <li className="px-3 py-2.5 text-sm text-muted-foreground">No book matches &ldquo;{q.trim()}&rdquo;.</li>}
          {results.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                onClick={() => {
                  onChange(b.id);
                  setQ("");
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
              >
                <span className="block w-8 shrink-0">
                  <BookCover book={b} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{b.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{b.author.split(",")[0]}</span>
                </span>
                <AvailabilityBadge book={b} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
