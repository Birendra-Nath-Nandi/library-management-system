"use client";

import { CopiesDialog } from "@/components/admin/copies-dialog";
import { searchText } from "@/lib/catalog";
import { ShowMore, usePaged } from "@/components/shared/show-more";
import { useCallback, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, Barcode, Download, LibraryBig, Pencil, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { ImportDialog } from "@/components/admin/import-dialog";
import { BookForm } from "@/components/admin/book-form";
import { BookCover } from "@/components/shared/book-cover";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { ResponsiveOverlay } from "@/components/shared/responsive-overlay";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useBooksWithMeta, useLibraryActions } from "@/hooks/useLibrary";
import { useIsWide } from "@/hooks/useMediaQuery";
import { bookCourses, DEPARTMENTS, getCourse } from "@/lib/academics";
import { booksToCsv, downloadCsv } from "@/lib/csv";
import { shelfLabel } from "@/lib/format";
import { GENRES, MATERIALS, MATERIAL_LABELS, SUBJECTS, type BookWithMeta, type DepartmentCode, type Genre, type Material, type Subject } from "@/types/library";

type Collection = "all" | "course" | "general";
type Stock = "all" | "out" | "low";

function CourseBadges({ book }: { book: BookWithMeta }) {
  const courses = bookCourses(book);
  if (courses.length === 0) return <Badge variant="outline" className="whitespace-nowrap">Out-of-course</Badge>;
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Badge variant="secondary" title={courses.map((c) => c.title).join(", ")}>
        {courses[0].code}
      </Badge>
      {courses.length > 1 && <span className="text-xs text-muted-foreground">+{courses.length - 1}</span>}
    </div>
  );
}

function SortHeader({ label, sorted, onClick }: { label: string; sorted: false | "asc" | "desc"; onClick: () => void }) {
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <button type="button" onClick={onClick} className="-ml-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {label}
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="sr-only">{sorted ? `sorted ${sorted === "asc" ? "ascending" : "descending"}` : "sort"}</span>
    </button>
  );
}

export function InventoryView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [importing, setImporting] = useState(false);
  const actions = useLibraryActions();
  const books = useBooksWithMeta();
  const isDesktop = useIsWide();

  const [query, setQuery] = useState("");
  const [collection, setCollection] = useState<Collection>("all");
  const [department, setDepartment] = useState<DepartmentCode | "all">("all");
  const [genre, setGenre] = useState<Genre | "all">("all");
  const [stock, setStock] = useState<Stock>("all");
  const [material, setMaterial] = useState<Material | "all">("all");
  const [subject, setSubject] = useState<Subject | "all">("all");
  const [copiesOf, setCopiesOf] = useState<string | null>(null);
  const [sorting, setSorting] = useState<SortingState>([{ id: "title", desc: false }]);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [bulkGenre, setBulkGenre] = useState<Genre | "">("");
  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null);

  const editId = params.get("edit");
  const creating = params.get("new") === "1";
  const editing = editId ? books.find((b) => b.id === editId) ?? null : null;
  const formOpen = creating || !!editing;

  const openForm = useCallback((q: string) => router.replace(`${pathname}?${q}`, { scroll: false }), [router, pathname]);
  const closeForm = useCallback(() => router.replace(pathname, { scroll: false }), [router, pathname]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return books.filter((b) => {
      if (needle) {
        const hay = searchText(b);
        if (!needle.split(/\s+/).every((t) => hay.includes(t))) return false;
      }
      if (collection === "course" && b.courseCodes.length === 0) return false;
      if (collection === "general" && b.courseCodes.length > 0) return false;
      if (department !== "all" && !bookCourses(b).some((c) => c.departments.includes(department as never))) return false;
      if (genre !== "all" && b.genre !== genre) return false;
      if (material !== "all" && b.material !== material) return false;
      if (subject !== "all" && b.subject !== subject) return false;
      if (stock === "out" && b.availableCopies > 0) return false;
      if (stock === "low" && b.availableCopies > 1) return false;
      return true;
    });
  }, [books, query, collection, department, genre, stock, material, subject]);

  const columns = useMemo<ColumnDef<BookWithMeta>[]>(
    () => [
      {
        id: "select",
        enableSorting: false,
        header: ({ table }) => (
          <Checkbox
            aria-label="Select all shown books"
            checked={table.getIsAllRowsSelected() ? true : table.getIsSomeRowsSelected() ? "indeterminate" : false}
            onCheckedChange={(v) => table.toggleAllRowsSelected(v === true)}
          />
        ),
        cell: ({ row }) => <Checkbox aria-label={`Select ${row.original.title}`} checked={row.getIsSelected()} onCheckedChange={(v) => row.toggleSelected(v === true)} />,
      },
      {
        id: "title",
        accessorFn: (b) => b.title,
        header: "Book",
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <span className="block w-9 shrink-0">
              <BookCover book={row.original} />
            </span>
            <span className="min-w-0">
              <span className="block max-w-[22rem] truncate font-display font-semibold">{row.original.title}</span>
              <span className="block max-w-[22rem] truncate text-xs text-muted-foreground">
                {row.original.author.split(",")[0]} · {row.original.isbn || "No ISBN recorded"}
              </span>
            </span>
          </div>
        ),
      },
      { id: "courses", header: "Courses", enableSorting: false, cell: ({ row }) => <CourseBadges book={row.original} /> },
      {
        id: "kind",
        accessorFn: (b) => b.material,
        header: "Kind",
        cell: ({ row }) => (
          <span className="block max-w-[11rem]">
            <span className="block truncate text-sm">{MATERIAL_LABELS[row.original.material]}</span>
            <span className="block truncate text-xs text-muted-foreground">{row.original.subject}</span>
          </span>
        ),
      },
      {
        id: "copies",
        accessorFn: (b) => b.availableCopies,
        header: "On shelf",
        cell: ({ row }) => (
          <span className="tabular-nums">
            <span className={row.original.availableCopies === 0 ? "font-semibold text-destructive" : "font-semibold"}>{row.original.availableCopies}</span>
            <span className="text-muted-foreground"> / {row.original.totalCopies}</span>
          </span>
        ),
      },
      { id: "shelf", header: "Location", enableSorting: false, cell: ({ row }) => <span className="text-xs text-muted-foreground">{shelfLabel(row.original)}</span> },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            <Button size="icon" variant="ghost" aria-label={`Copies of ${row.original.title}`} onClick={() => setCopiesOf(row.original.id)}>
              <Barcode />
            </Button>
            <Button size="icon" variant="ghost" aria-label={`Edit ${row.original.title}`} onClick={() => openForm(`edit=${row.original.id}`)}>
              <Pencil />
            </Button>
            <Button size="icon" variant="ghost" aria-label={`Delete ${row.original.title}`} onClick={() => setPendingDelete([row.original.id])}>
              <Trash2 />
            </Button>
          </div>
        ),
      },
    ],
    [openForm]
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting, rowSelection: selection },
    onSortingChange: setSorting,
    onRowSelectionChange: setSelection,
    getRowId: (b) => b.id,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const selectedIds = Object.keys(selection).filter((id) => selection[id] && books.some((b) => b.id === id));
  const filtersActive = query !== "" || collection !== "all" || department !== "all" || genre !== "all" || stock !== "all";

  function exportCsv() {
    const list = selectedIds.length ? books.filter((b) => selectedIds.includes(b.id)) : rows;
    downloadCsv(`mit-library-books-${new Date().toISOString().slice(0, 10)}.csv`, booksToCsv(list));
    toast.success(`Exported ${list.length} ${list.length === 1 ? "book" : "books"}`);
  }

  async function applyBulkGenre() {
    if (!bulkGenre) return;
    const r = await actions.bulkUpdateGenre(selectedIds, bulkGenre);
    if (r.ok) {
      toast.success(r.message ?? "Updated");
      setBulkGenre("");
      setSelection({});
    } else toast.error(r.error);
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    const ids = pendingDelete;
    setPendingDelete(null);
    const r = await actions.deleteBooks(ids);
    if (r.ok) {
      toast.success(r.message ?? "Deleted");
      setSelection({});
    } else toast.error(r.error);
  }

  const sortedRows = table.getRowModel().rows;
  const paged = usePaged(sortedRows, `${query}|${collection}|${department}|${genre}|${stock}|${material}|${subject}`, 50);

  return (
    <>
      <ImportDialog kind="books" open={importing} onOpenChange={setImporting} />
      <PageHeader
        title="Books"
        description="Add, edit and organise the library inventory."
        actions={
          <>
            <Button variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
              <Download /> Export CSV
            </Button>
            <Button variant="outline" onClick={() => setImporting(true)}>
              <Upload /> Import CSV
            </Button>
            <Button onClick={() => openForm("new=1")}>
              <Plus /> Add book
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Title, author, ISBN or course" aria-label="Search books" className="h-10 pl-9" />
        </div>
        <Select value={collection} onValueChange={(v) => setCollection(v as Collection)}>
          <SelectTrigger className="h-10 w-[9.5rem]" aria-label="Collection">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All books</SelectItem>
            <SelectItem value="course">Course books</SelectItem>
            <SelectItem value="general">Out-of-course</SelectItem>
          </SelectContent>
        </Select>
        <Select value={material} onValueChange={(v) => setMaterial(v as Material | "all")}>
          <SelectTrigger className="h-10 w-[11rem]" aria-label="Kind of item">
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
        <Select value={subject} onValueChange={(v) => setSubject(v as Subject | "all")}>
          <SelectTrigger className="h-10 w-[12rem]" aria-label="Subject">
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
        <Select value={department} onValueChange={(v) => setDepartment(v as DepartmentCode | "all")}>
          <SelectTrigger className="h-10 w-[10.5rem]" aria-label="Department">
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
        <Select value={genre} onValueChange={(v) => setGenre(v as Genre | "all")}>
          <SelectTrigger className="h-10 w-[10rem]" aria-label="Category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {GENRES.map((g) => (
              <SelectItem key={g} value={g}>
                {g}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={stock} onValueChange={(v) => setStock(v as Stock)}>
          <SelectTrigger className="h-10 w-[9.5rem]" aria-label="Stock level">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any stock</SelectItem>
            <SelectItem value="low">1 or none left</SelectItem>
            <SelectItem value="out">Out of stock</SelectItem>
          </SelectContent>
        </Select>
        {filtersActive && (
          <Button
            variant="ghost"
            onClick={() => {
              setQuery("");
              setCollection("all");
              setDepartment("all");
              setGenre("all");
              setStock("all");
            }}
          >
            <X /> Clear
          </Button>
        )}
      </div>

      <div className="mt-4 flex min-h-10 flex-wrap items-center gap-2" aria-live="polite">
        {selectedIds.length > 0 ? (
          <div className="flex w-full flex-wrap items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2">
            <span className="text-sm font-medium">{selectedIds.length} selected</span>
            <Select value={bulkGenre} onValueChange={(v) => setBulkGenre(v as Genre)}>
              <SelectTrigger className="h-9 w-[11rem]" aria-label="Move selected books to a category">
                <SelectValue placeholder="Move to category" />
              </SelectTrigger>
              <SelectContent>
                {GENRES.map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" variant="secondary" disabled={!bulkGenre} onClick={applyBulkGenre}>
              Apply
            </Button>
            <Button size="sm" variant="outline" onClick={() => setPendingDelete(selectedIds)}>
              <Trash2 /> Delete
            </Button>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelection({})}>
              Clear selection
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{rows.length === books.length ? `${books.length} books` : `${rows.length} of ${books.length} books`}</p>
        )}
      </div>

      <div className="mt-2">
        {rows.length === 0 ? (
          <EmptyState
            icon={LibraryBig}
            title={books.length === 0 ? "The library has no books yet" : "No books match"}
            description={books.length === 0 ? "Add the first title to start building the catalog." : "Try a different search or clear the filters."}
            action={books.length === 0 ? { label: "Add a book", onClick: () => openForm("new=1") } : undefined}
          />
        ) : isDesktop ? (
          <div className="overflow-hidden rounded-xl border bg-card">
            <Table aria-label="Books inventory">
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id} className="hover:bg-transparent">
                    {hg.headers.map((h) => (
                      <TableHead key={h.id} className={h.column.id === "select" ? "w-10" : undefined}>
                        {h.isPlaceholder ? null : h.column.getCanSort() ? (
                          <SortHeader label={String(h.column.columnDef.header)} sorted={h.column.getIsSorted()} onClick={h.column.getToggleSortingHandler() as () => void} />
                        ) : (
                          flexRender(h.column.columnDef.header, h.getContext())
                        )}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {paged.visible.map((row) => (
                  <TableRow key={row.id} data-state={row.getIsSelected() ? "selected" : undefined}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <ul className="space-y-3" aria-label="Books inventory">
            {paged.visible.map((row) => {
              const b = row.original;
              return (
                <li key={b.id} className="flex gap-3 rounded-xl border bg-card p-3">
                  <Checkbox className="mt-1" aria-label={`Select ${b.title}`} checked={row.getIsSelected()} onCheckedChange={(v) => row.toggleSelected(v === true)} />
                  <div className="w-12 shrink-0 self-start">
                    <BookCover book={b} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 font-display font-semibold leading-snug">{b.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{b.author.split(",")[0]}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                      <CourseBadges book={b} />
                      <span className="tabular-nums">
                        <span className={b.availableCopies === 0 ? "font-semibold text-destructive" : "font-semibold"}>{b.availableCopies}</span>
                        <span className="text-muted-foreground"> / {b.totalCopies} on shelf</span>
                      </span>
                    </div>
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => openForm(`edit=${b.id}`)}>
                        <Pencil /> Edit
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setPendingDelete([b.id])}>
                        <Trash2 /> Delete
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <ShowMore more={paged.more} total={sortedRows.length} size={paged.size} onClick={paged.showMore} />
      </div>

      <ResponsiveOverlay
        open={formOpen}
        onOpenChange={(o) => !o && closeForm()}
        title={editing ? "Edit book" : "Add a book"}
        description={editing ? editing.title : "Fill in the details, or enter an ISBN and look it up."}
        widthClass="max-w-2xl"
      >
        {formOpen && <BookForm key={editing?.id ?? "new"} book={editing} onDone={closeForm} />}
      </ResponsiveOverlay>

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(o) => !o && setPendingDelete(null)}
        title={pendingDelete && pendingDelete.length > 1 ? `Delete ${pendingDelete.length} books?` : "Delete this book?"}
        description="Their loan history, reviews and waitlists are removed too. Books that are out on loan can't be deleted. This can't be undone."
        confirmLabel="Delete"
        cancelLabel="Keep"
        destructive
        onConfirm={confirmDelete}
      />
      <CopiesDialog book={copiesOf ? books.find((b) => b.id === copiesOf) ?? null : null} onClose={() => setCopiesOf(null)} />
    </>
  );
}
