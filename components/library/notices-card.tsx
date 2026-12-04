"use client";

import { Megaphone } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useExtra } from "@/lib/extras-client";
import type { NoticeRow } from "@/server/extras";

const when = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Current notices from the library. Renders nothing when there are none. */
export function NoticesCard() {
  const { data } = useExtra<NoticeRow[]>("notices");
  if (!data?.length) return null;
  return (
    <Card className="border-primary/30 bg-primary/[0.04]">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Megaphone className="h-4 w-4 text-primary" aria-hidden="true" /> Notices</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {data.map((n) => (
          <div key={n.id}>
            <p className="text-sm font-medium">{n.title} <span className="font-normal text-muted-foreground">· {when(n.createdAt)}</span></p>
            {n.body && <p className="mt-0.5 text-sm text-muted-foreground">{n.body}</p>}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
