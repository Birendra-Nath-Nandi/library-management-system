import { Badge } from "@/components/ui/badge";
import type { BookWithMeta } from "@/types/library";

export function AvailabilityBadge({ book, className }: { book: Pick<BookWithMeta, "freeCopies" | "totalCopies"> & { material?: BookWithMeta["material"] }; className?: string }) {
  if (book.material === "departmental") return <Badge variant="secondary" className={className}>Departmental library, read there</Badge>;
  const available = book.freeCopies > 0;
  return (
    <Badge variant={available ? "success" : "warning"} className={className}>
      {available ? `${book.freeCopies} of ${book.totalCopies} available` : "Waitlist only"}
    </Badge>
  );
}
