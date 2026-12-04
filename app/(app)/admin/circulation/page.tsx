import { Suspense } from "react";
import type { Metadata } from "next";
import { CirculationView } from "@/components/admin/circulation-view";
import { ListSkeleton } from "@/components/shared/skeletons";

export const metadata: Metadata = { title: "Circulation desk" };

export default function CirculationPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={4} />}>
      <CirculationView />
    </Suspense>
  );
}
