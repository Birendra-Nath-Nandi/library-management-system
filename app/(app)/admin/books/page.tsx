import { Suspense } from "react";
import type { Metadata } from "next";
import { InventoryView } from "@/components/admin/inventory-view";
import { ListSkeleton } from "@/components/shared/skeletons";

export const metadata: Metadata = { title: "Books" };

export default function AdminBooksPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <InventoryView />
    </Suspense>
  );
}
