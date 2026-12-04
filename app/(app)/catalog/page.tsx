import { Suspense } from "react";
import type { Metadata } from "next";
import { CatalogExplorer } from "@/components/catalog/catalog-explorer";
import { CatalogSkeleton } from "@/components/shared/skeletons";

export const metadata: Metadata = { title: "Catalog" };

export default function CatalogPage() {
  // useSearchParams (?book= and ?q=) requires a Suspense boundary
  return (
    <Suspense fallback={<CatalogSkeleton />}>
      <CatalogExplorer />
    </Suspense>
  );
}
