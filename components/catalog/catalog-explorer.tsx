"use client";

import { ShowMore, usePaged } from "@/components/shared/show-more";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LayoutGrid, List, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { BookCard } from "@/components/catalog/book-card";
import { BookDetailsOverlay } from "@/components/catalog/book-details-overlay";
import { BookList } from "@/components/catalog/book-list";
import { FilterPanel } from "@/components/catalog/catalog-filters";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAuth, useBooksWithMeta, useCatalog, useWishlistIds } from "@/hooks/useLibrary";
import { COURSES, DEPARTMENTS, SEMESTERS, coursesOf, getDepartment, ordinal } from "@/lib/academics";
import { cn } from "@/lib/utils";
import { DEFAULT_CATALOG_FILTERS, type CatalogFilters, type CatalogSortKey, type CollectionFilter, type DepartmentCode } from "@/types/library";

const SORTS: { value: CatalogSortKey; label: string }[] = [
  { value: "relevance", label: "Best match" },
  { value: "title-asc", label: "Title, A to Z" },
  { value: "title-desc", label: "Title, Z to A" },
  { value: "author-asc", label: "Author, A to Z" },
  { value: "year-desc", label: "Newest first" },
  { value: "year-asc", label: "Oldest first" },
  { value: "rating-desc", label: "Highest rated" },
  { value: "availability-desc", label: "Most available" },
];

const VIEW_KEY = "lms-catalog-view";

const COLLECTIONS: { value: CollectionFilter; label: string; hint: string }[] = [
  { value: "all", label: "All books", hint: "Everything in the library" },
  { value: "course", label: "Course books", hint: "Prescribed for a B.Tech course" },
  { value: "general", label: "Out-of-course", hint: "Reading beyond the syllabus" },
];

function initialFilters(params: URLSearchParams): CatalogFilters {
  const dept = params.get("dept");
  const sem = Number(params.get("sem"));
  const course = params.get("course");
  const validDept = DEPARTMENTS.some((d) => d.code === dept) ? (dept as DepartmentCode) : null;
  const scope = params.get("scope");
  return {
    ...DEFAULT_CATALOG_FILTERS,
    query: params.get("q") ?? "",
    collection: scope === "course" || scope === "general" ? scope : validDept || course ? "course" : "all",
    department: validDept,
    semester: Number.isInteger(sem) && sem >= 1 && sem <= 8 ? sem : null,
    courseCode: course && COURSES.some((c) => c.code === course) ? course : null,
  };
}

export function CatalogExplorer() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selectedBookId = params.get("book");

  const [filters, setFilters] = useState<CatalogFilters>(() => initialFilters(new URLSearchParams(params.toString())));
  const [view, setView] = useState<"grid" | "list">("grid");
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_KEY);
      if (saved === "grid" || saved === "list") setView(saved);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const changeView = (next: "grid" | "list") => {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* ignore */
    }
  };

  const all = useBooksWithMeta();
  const { books, total, years } = useCatalog(filters);
  const savedIds = useWishlistIds();
  const paged = usePaged(books, books, 48);
  const { user } = useAuth();

  const genreCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const b of all) counts[b.genre] = (counts[b.genre] ?? 0) + 1;
    return counts;
  }, [all]);

  const patch = useCallback((p: Partial<CatalogFilters>) => setFilters((f) => ({ ...f, ...p })), []);
  const reset = useCallback(
    () =>
      setFilters((f) => ({
        ...DEFAULT_CATALOG_FILTERS,
        query: f.query,
        sort: f.sort,
        collection: f.collection,
        department: f.department,
        semester: f.semester,
        courseCode: f.courseCode,
      })),
    []
  );

  const counts = useMemo(
    () => ({
      all: all.length,
      course: all.filter((b) => b.courseCodes.length > 0).length,
      general: all.filter((b) => b.courseCodes.length === 0).length,
    }),
    [all]
  );
  const courseOptions = useMemo(() => coursesOf(filters.department, filters.semester), [filters.department, filters.semester]);
  const changeAcademic = (p: Partial<CatalogFilters>) =>
    setFilters((f) => {
      const next = { ...f, ...p };
      const valid = next.courseCode ? coursesOf(next.department, next.semester).some((c) => c.code === next.courseCode) : true;
      return { ...next, courseCode: valid ? next.courseCode : null };
    });
  const mine = user?.department && user.semester ? { department: user.department, semester: user.semester } : null;
  const showingMine = !!mine && filters.collection === "course" && filters.department === mine.department && filters.semester === mine.semester && !filters.courseCode;

  const activeCount =
    filters.genres.length +
    (filters.material !== "all" ? 1 : 0) +
    (filters.subject !== "all" ? 1 : 0) +
    (filters.availability !== "all" ? 1 : 0) +
    (filters.yearFrom !== null || filters.yearTo !== null ? 1 : 0) +
    (filters.minRating > 0 ? 1 : 0);

  const openBook = useCallback((id: string) => router.replace(`${pathname}?book=${id}`, { scroll: false }), [router, pathname]);
  const closeBook = useCallback(() => router.replace(pathname, { scroll: false }), [router, pathname]);

  const chips: { key: string; label: string; clear: () => void }[] = [
    ...filters.genres.map((g) => ({ key: `g-${g}`, label: g, clear: () => patch({ genres: filters.genres.filter((x) => x !== g) }) })),
    ...(filters.availability !== "all"
      ? [{ key: "avail", label: filters.availability === "available" ? "Available now" : "Waitlist only", clear: () => patch({ availability: "all" as const }) }]
      : []),
    ...(filters.yearFrom !== null || filters.yearTo !== null
      ? [{ key: "year", label: `${filters.yearFrom ?? years.min} to ${filters.yearTo ?? years.max}`, clear: () => patch({ yearFrom: null, yearTo: null }) }]
      : []),
    ...(filters.minRating > 0 ? [{ key: "rating", label: `${filters.minRating}+ stars`, clear: () => patch({ minRating: 0 }) }] : []),
  ];

  const panel = (idPrefix: string) => (
    <FilterPanel
      idPrefix={idPrefix}
      filters={filters}
      onChange={patch}
      onReset={reset}
      genreCounts={genreCounts}
      years={years}
      activeCount={activeCount}
    />
  );

  return (
    <>
      <PageHeader title="Catalog" description="Browse by department and course, or look beyond the syllabus. Reserve a book here and collect it at the library desk." />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="hidden lg:block" aria-label="Filters">
          <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto pr-2 [scrollbar-gutter:stable]">{panel("desk")}</div>
        </aside>

        <section aria-label="Results" className="min-w-0">
          <div role="radiogroup" aria-label="Collection" className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
            {COLLECTIONS.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={filters.collection === c.value}
                title={c.hint}
                onClick={() => changeAcademic(c.value === "course" ? { collection: c.value } : { collection: c.value, department: null, semester: null, courseCode: null })}
                className={cn(
                  "rounded-lg px-2 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  filters.collection === c.value ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {c.label}
                <span className="ml-1.5 text-xs font-normal text-muted-foreground">{counts[c.value]}</span>
              </button>
            ))}
          </div>

          {filters.collection === "course" && (
            <div className="mb-4 rounded-xl border bg-card p-3 sm:p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="dept-select" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                    Department
                  </label>
                  <Select value={filters.department ?? "all"} onValueChange={(v) => changeAcademic({ department: v === "all" ? null : (v as DepartmentCode) })}>
                    <SelectTrigger id="dept-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All departments</SelectItem>
                      {DEPARTMENTS.map((d) => (
                        <SelectItem key={d.code} value={d.code}>
                          {d.code} · {d.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label htmlFor="sem-select" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                    Semester
                  </label>
                  <Select value={filters.semester === null ? "all" : String(filters.semester)} onValueChange={(v) => changeAcademic({ semester: v === "all" ? null : Number(v) })}>
                    <SelectTrigger id="sem-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any semester</SelectItem>
                      {SEMESTERS.map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {ordinal(n)} semester
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label htmlFor="course-select" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                    Course
                  </label>
                  <Select value={filters.courseCode ?? "all"} onValueChange={(v) => patch({ courseCode: v === "all" ? null : v })}>
                    <SelectTrigger id="course-select">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All courses ({courseOptions.length})</SelectItem>
                      {courseOptions.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.title} ({c.code}, sem {c.semester})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {mine && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
                  <Button
                    size="sm"
                    variant={showingMine ? "secondary" : "outline"}
                    onClick={() => changeAcademic({ collection: "course", department: mine.department, semester: mine.semester, courseCode: null })}
                  >
                    My semester: {getDepartment(mine.department)?.short}, {ordinal(mine.semester)}
                  </Button>
                  <span className="text-xs text-muted-foreground">Books for the courses you are studying now.</span>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                type="search"
                value={filters.query}
                onChange={(e) => patch({ query: e.target.value })}
                placeholder="Title, author, ISBN or course"
                aria-label="Search the catalog"
                className="h-10 pl-9 pr-9"
              />
              {filters.query && (
                <button
                  type="button"
                  onClick={() => patch({ query: "" })}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <Select value={filters.sort} onValueChange={(v) => patch({ sort: v as CatalogSortKey })}>
              <SelectTrigger className="h-10 w-[10.5rem]" aria-label="Sort books">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORTS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button variant="outline" className="h-10 lg:hidden" onClick={() => setFiltersOpen(true)}>
              <SlidersHorizontal /> Filters
              {activeCount > 0 && <Badge className="ml-0.5 px-1.5">{activeCount}</Badge>}
            </Button>

            <div role="group" aria-label="View" className="inline-flex rounded-md border bg-card p-0.5">
              {(["grid", "list"] as const).map((v) => (
                <Button
                  key={v}
                  size="icon"
                  variant={view === v ? "secondary" : "ghost"}
                  className={cn("h-9 w-9", view === v && "shadow-none")}
                  aria-pressed={view === v}
                  aria-label={v === "grid" ? "Grid view" : "List view"}
                  onClick={() => changeView(v)}
                >
                  {v === "grid" ? <LayoutGrid /> : <List />}
                </Button>
              ))}
            </div>
          </div>

          <div className="mt-4 flex min-h-8 flex-wrap items-center gap-2" aria-live="polite">
            <p className="text-sm text-muted-foreground">
              {books.length === total ? `${total} books` : `${books.length} of ${total} books`}
            </p>
            {chips.map((c) => (
              <Badge key={c.key} variant="secondary" className="gap-1 pr-1">
                {c.label}
                <button
                  type="button"
                  onClick={c.clear}
                  aria-label={`Remove filter ${c.label}`}
                  className="rounded p-0.5 hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>

          <div className="mt-3">
            {books.length === 0 ? (
              <EmptyState
                icon={SearchX}
                title="No books match"
                description="Try a shorter search or remove a filter to see more of the catalog."
                action={{ label: "Clear search and filters", onClick: () => setFilters({ ...DEFAULT_CATALOG_FILTERS }) }}
              />
            ) : view === "grid" ? (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
                {paged.visible.map((b) => (
                  <li key={b.id}>
                    <BookCard book={b} saved={savedIds.has(b.id)} onOpen={openBook} />
                  </li>
                ))}
              </ul>
            ) : (
              <BookList books={paged.visible} savedIds={savedIds} sort={filters.sort} onSortChange={(s) => patch({ sort: s })} onOpen={openBook} />
            )}
            <ShowMore more={paged.more} total={books.length} size={paged.size} onClick={paged.showMore} />
          </div>
        </section>
      </div>

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="left" className="flex w-[19rem] flex-col gap-0 p-0">
          <SheetHeader className="border-b p-4 text-left">
            <SheetTitle>Filters</SheetTitle>
            <SheetDescription>{books.length} books match</SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto p-4">{panel("sheet")}</div>
          <div className="pb-safe border-t p-4 [--pb-base:1rem]">
            <Button className="w-full" onClick={() => setFiltersOpen(false)}>
              Show {books.length} {books.length === 1 ? "book" : "books"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <BookDetailsOverlay bookId={selectedBookId} onClose={closeBook} />
    </>
  );
}
