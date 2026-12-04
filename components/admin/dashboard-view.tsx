"use client";

import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { AlertTriangle, ArrowLeftRight, BookCheck, BookMarked, CircleDollarSign, Library, Users } from "lucide-react";
import { AnalyticsTiles } from "@/components/admin/analytics-tiles";
import { KpiCard } from "@/components/member/kpi-card";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDesk, useOverview } from "@/hooks/useAdmin";
import { useAuth } from "@/hooks/useLibrary";
import { formatMoney, plural } from "@/lib/format";

export function AdminDashboardView() {
  const { user } = useAuth();
  const { kpis, recent } = useOverview();
  const desk = useDesk();
  const overdue = desk.activeLoans.filter((l) => l.status === "overdue");
  const requests = desk.activeLoans.filter((l) => l.loan.returnRequestedAt);
  const attentionCount = overdue.length + desk.pickups.length + requests.length;

  return (
    <>
      <PageHeader
        title={`Hello, ${user?.name.split(" ")[0] ?? "Librarian"}`}
        description="What is happening in the MIT Central Library today."
        actions={
          <Button asChild>
            <Link href="/admin/circulation">
              <ArrowLeftRight /> Open circulation desk
            </Link>
          </Button>
        }
      />

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard icon={Library} label="Titles in the library" value={kpis.titles.toLocaleString("en-IN")} hint={`${kpis.copies.toLocaleString("en-IN")} copies in total`} />
        <KpiCard
          icon={BookMarked}
          label="Books on loan"
          value={kpis.onLoan.toLocaleString("en-IN")}
          tone={kpis.overdue > 0 ? "warn" : "default"}
          hint={kpis.overdue > 0 ? `${kpis.overdue} overdue` : "None overdue"}
        />
        <KpiCard
          icon={Users}
          label="Active members"
          value={kpis.activeMembers.toLocaleString("en-IN")}
          hint={kpis.suspendedMembers > 0 ? `${kpis.suspendedMembers} suspended` : "No suspensions"}
        />
        <KpiCard
          icon={CircleDollarSign}
          label="Fines to collect"
          value={formatMoney(kpis.unpaidFines)}
          tone={kpis.unpaidFines > 0 ? "bad" : "good"}
          hint={`${formatMoney(kpis.accruingFines)} building up on overdue books · ${formatMoney(kpis.collectedThisMonth)} collected this month`}
        />
      </section>

      <AnalyticsTiles />

      <div className="mt-6">
        <Card>
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div>
              <CardTitle>Needs attention</CardTitle>
              <CardDescription>{attentionCount === 0 ? "Nothing waiting." : `${plural(attentionCount, "item")} for the desk.`}</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/admin/circulation">Open desk</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {attentionCount === 0 ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <BookCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" /> No overdue books, pickups or return requests.
              </p>
            ) : (
              <ul className="divide-y">
                {overdue.slice(0, 4).map((o) => (
                  <li key={o.loan.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{o.book.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {o.member.name} · {plural(o.daysOverdue, "day")} overdue
                      </p>
                    </div>
                    <Badge variant="destructive" className="shrink-0">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" /> {formatMoney(o.fineIfReturned)}
                    </Badge>
                  </li>
                ))}
                {desk.pickups.slice(0, 3).map((p) => (
                  <li key={p.reservation.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{p.book.title}</p>
                      <p className="truncate text-xs text-muted-foreground">{p.member.name} is collecting this</p>
                    </div>
                    <Badge variant="success" className="shrink-0">
                      Pickup
                    </Badge>
                  </li>
                ))}
                {requests.slice(0, 3).map((r) => (
                  <li key={r.loan.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{r.book.title}</p>
                      <p className="truncate text-xs text-muted-foreground">{r.member.name} is returning this</p>
                    </div>
                    <Badge variant="secondary" className="shrink-0">
                      Return
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Recent activity</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {recent.map((a) => (
              <li key={a.id} className="flex items-baseline justify-between gap-4 py-2.5 text-sm first:pt-0 last:pb-0">
                <span className="min-w-0">{a.message}</span>
                <time dateTime={a.createdAt} className="shrink-0 text-xs text-muted-foreground">
                  {formatDistanceToNow(new Date(a.createdAt), { addSuffix: true })}
                </time>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </>
  );
}
