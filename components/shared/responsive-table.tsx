"use client";

import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";

interface ResponsiveTableProps<T> {
  data: T[];
  columns: ColumnDef<T, any>[];
  getRowId: (row: T) => string;
  /** Stacked card used below 768px, so nobody has to scroll a wide table sideways */
  renderCard: (row: T) => React.ReactNode;
  onRowClick?: (row: T) => void;
  className?: string;
  /** Narrowest window (px) that gets the table; narrower windows get cards. Raise it when the page also has a side panel. */
  minViewport?: number;
  /** Share the width between columns instead of sizing to content, so long text truncates rather than overflowing */
  fixedLayout?: boolean;
  /** Accessible name for the table */
  label: string;
}

/** TanStack table on tablet and desktop, stacked cards on phones. */
export function ResponsiveTable<T>({ data, columns, getRowId, renderCard, onRowClick, className, label, minViewport = 1024, fixedLayout }: ResponsiveTableProps<T>) {
  const isDesktop = useMediaQuery(`(min-width: ${minViewport}px)`);
  const table = useReactTable({ data, columns, getRowId, getCoreRowModel: getCoreRowModel() });

  if (!isDesktop) {
    return (
      <ul className={cn("space-y-3", className)} aria-label={label}>
        {data.map((row) => (
          <li key={getRowId(row)}>{renderCard(row)}</li>
        ))}
      </ul>
    );
  }

  return (
    <div className={cn("overflow-x-auto rounded-xl border bg-card", className)}>
      <Table aria-label={label} className={cn(fixedLayout && "table-fixed")}>
        <TableHeader>
          {table.getHeaderGroups().map((hg) => (
            <TableRow key={hg.id} className="hover:bg-transparent">
              {hg.headers.map((h) => (
                <TableHead key={h.id} style={{ width: h.column.columnDef.size ? h.column.columnDef.size : undefined }}>
                  {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow
              key={row.id}
              className={cn(onRowClick && "cursor-pointer")}
              onClick={onRowClick ? () => onRowClick(row.original) : undefined}
            >
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
