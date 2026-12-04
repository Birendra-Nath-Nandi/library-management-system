import { Suspense } from "react";
import type { Metadata } from "next";
import { MembersView } from "@/components/admin/members-view";
import { ListSkeleton } from "@/components/shared/skeletons";

export const metadata: Metadata = { title: "Members" };

export default function MembersPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={5} />}>
      <MembersView />
    </Suspense>
  );
}
