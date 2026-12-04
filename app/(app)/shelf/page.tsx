import { Suspense } from "react";
import type { Metadata } from "next";
import { ShelfView } from "@/components/member/shelf-view";
import { ListSkeleton } from "@/components/shared/skeletons";

export const metadata: Metadata = { title: "My Shelf" };

export default function ShelfPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <ShelfView />
    </Suspense>
  );
}
