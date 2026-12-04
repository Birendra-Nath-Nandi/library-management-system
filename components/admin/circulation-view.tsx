"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DeskFines } from "@/components/admin/desk-fines";
import { DeskIssue } from "@/components/admin/desk-issue";
import { DeskReturn } from "@/components/admin/desk-return";
import { DeskRoom } from "@/components/admin/desk-room";
import { PageHeader } from "@/components/shared/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDesk } from "@/hooks/useAdmin";

const TABS = ["issue", "return", "fines", "room"] as const;
type TabId = (typeof TABS)[number];

export function CirculationView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { pickups, activeLoans, pendingFines } = useDesk();
  const raw = params.get("tab");
  const tab: TabId = (TABS as readonly string[]).includes(raw ?? "") ? (raw as TabId) : "issue";
  const setTab = useCallback((t: string) => router.replace(`${pathname}?tab=${t}`, { scroll: false }), [router, pathname]);

  return (
    <>
      <PageHeader title="Circulation desk" description="Hand over reserved books, take returns and collect fines. Everything happens in person at the library desk." />
      <Tabs value={tab} onValueChange={setTab}>
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList className="h-11">
            <TabsTrigger value="issue">Issue ({pickups.length} waiting)</TabsTrigger>
            <TabsTrigger value="return">Return ({activeLoans.length} out)</TabsTrigger>
            <TabsTrigger value="fines">Fines ({pendingFines.length})</TabsTrigger>
            <TabsTrigger value="room">Reading room</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="issue">
          <DeskIssue />
        </TabsContent>
        <TabsContent value="return">
          <DeskReturn />
        </TabsContent>
        <TabsContent value="fines">
          <DeskFines />
        </TabsContent>
        <TabsContent value="room">
          <DeskRoom />
        </TabsContent>
      </Tabs>
    </>
  );
}
