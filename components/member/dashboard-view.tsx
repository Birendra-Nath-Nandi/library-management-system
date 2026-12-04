"use client";

import { NoticesCard } from "@/components/library/notices-card";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, BookMarked, BookOpenCheck, CalendarClock, CircleDollarSign, Hourglass, Target } from "lucide-react";
import { KpiCard } from "@/components/member/kpi-card";
import { AvailabilityBadge } from "@/components/catalog/availability-badge";
import { BookCover } from "@/components/shared/book-cover";
import { EmptyState } from "@/components/shared/empty-state";
import { Stars } from "@/components/shared/star-rating";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useAuth, useBooksWithMeta, useMemberPortal, useSettings } from "@/hooks/useLibrary";
import { bookCourses, getDepartment, ordinal } from "@/lib/academics";
import { dueLabel, formatDate, formatMoney, greeting, plural } from "@/lib/format";

export function DashboardView() {
  const router = useRouter();
  const { user } = useAuth();
  const { settings } = useSettings();
  const portal = useMemberPortal();
  const books = useBooksWithMeta();

  if (!user) return null;
  const { kpis, activeLoans, queue } = portal;
  const firstName = user.name.split(" ")[0];
  const blocked = kpis.unpaidFines >= settings.fineBlockThreshold && kpis.unpaidFines > 0;
  const readyHolds = queue.filter((q) => q.reservation.status === "ready");
  const overdue = activeLoans.filter((l) => l.status === "overdue");

  const nextDue = kpis.nextDue;
  const dueTone = !nextDue ? "default" : nextDue.daysLeft < 0 ? "bad" : nextDue.daysLeft <= 3 ? "warn" : "good";
  const slotsLeft = Math.max(0, kpis.maxBooks - kpis.activeLoanCount);

  // Borrowable picks the member isn't already holding, best rated first
  const heldIds = new Set([...activeLoans.map((l) => l.book.id), ...queue.map((q) => q.book.id)]);
  const byRating = (a: (typeof books)[number], b: (typeof books)[number]) => b.ratingAverage - a.ratingAverage || b.reviewCount - a.reviewCount;
  const forSemester = user.department
    ? books
        .filter(
          (b) =>
            !heldIds.has(b.id) &&
            bookCourses(b).some((c) => c.departments.includes(user.department!) && (user.semester === null || c.semester === user.semester))
        )
        .sort((a, b) => Number(b.freeCopies > 0) - Number(a.freeCopies > 0) || byRating(a, b))
        .slice(0, 8)
    : [];
  const picks = books
    .filter((b) => b.courseCodes.length === 0 && b.freeCopies > 0 && !heldIds.has(b.id))
    .sort(byRating)
    .slice(0, 6);

  return (
    <>
      <div className="mb-6">
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
          {greeting()}, {firstName}
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground md:text-base">
          {user.department ? `${getDepartment(user.department)?.name}${user.semester ? `, ${ordinal(user.semester)} semester` : ""}. ` : ""}
          Here is where your reading stands today.
        </p>
      </div>

      <div className="mb-6 empty:hidden"><NoticesCard /></div>

      {(user.status === "suspended" || blocked || readyHolds.length > 0 || overdue.length > 0) && (
        <div className="mb-6 space-y-3" aria-label="Alerts">
          {user.status === "suspended" && (
            <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Your membership is suspended, so you can&apos;t borrow or renew. Please speak to the librarian at the library desk.
            </div>
          )}
          {blocked && user.status !== "suspended" && (
            <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
              <CircleDollarSign className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Borrowing is paused until your fines drop below {formatMoney(settings.fineBlockThreshold)}. You owe {formatMoney(kpis.unpaidFines)}. Pay at the library desk to continue.
            </div>
          )}
          {overdue.length > 0 && (
            <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                {plural(overdue.length, "book")} overdue: {overdue.map((o) => `"${o.book.title}"`).join(", ")}. Late fees add up every day.{" "}
                <Link href="/shelf?tab=loans" className="font-medium underline underline-offset-2">
                  Go to My Shelf
                </Link>
              </span>
            </div>
          )}
          {readyHolds.map((h) => (
            <div key={h.reservation.id} className="flex flex-col gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-start gap-3 text-sm">
                <BookOpenCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span>
                  <strong className="font-semibold">&ldquo;{h.book.title}&rdquo;</strong> is set aside for you at the library desk
                  {h.reservation.holdExpiresAt ? `. Collect it by ${formatDate(h.reservation.holdExpiresAt)} with your digital card.` : "."}
                </span>
              </p>
              <Button asChild size="sm" variant="outline">
                <Link href="/card">Open digital card</Link>
              </Button>
            </div>
          ))}
        </div>
      )}

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard
          icon={BookMarked}
          label="Active loans"
          value={
            <>
              {kpis.activeLoanCount}
              <span className="text-lg font-normal text-muted-foreground"> of {kpis.maxBooks}</span>
            </>
          }
          hint={slotsLeft > 0 ? `${plural(slotsLeft, "slot")} left` : "Loan limit reached"}
          tone={slotsLeft === 0 ? "warn" : "default"}
        />
        <KpiCard
          icon={CalendarClock}
          label="Next due"
          tone={dueTone}
          value={nextDue ? dueLabel(nextDue.daysLeft) : "Nothing due"}
          hint={nextDue ? `${nextDue.book.title}, ${formatDate(nextDue.loan.dueAt)}` : "Collect a book from the library desk to start the clock"}
        />
        <KpiCard
          icon={CircleDollarSign}
          label="Unpaid fines"
          tone={kpis.unpaidFines > 0 ? "bad" : "good"}
          value={formatMoney(kpis.unpaidFines)}
          hint={
            kpis.accruingFines > 0
              ? `${formatMoney(kpis.accruingFines)} more building up on overdue books`
              : kpis.unpaidFines > 0
                ? "Pay at the library desk"
                : "You're all clear"
          }
        />
        <KpiCard
          icon={Target}
          label="Reading goal"
          value={
            <>
              {kpis.readThisYear}
              <span className="text-lg font-normal text-muted-foreground"> of {kpis.goal}</span>
            </>
          }
          hint={`${kpis.goalPercent}% of this year's goal`}
        >
          <Progress value={kpis.goalPercent} aria-label="Yearly reading goal" className="h-2.5" />
        </KpiCard>
      </section>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle>Current loans</CardTitle>
            <Button asChild variant="ghost" size="sm" className="-mr-3">
              <Link href="/shelf?tab=loans">View all</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {activeLoans.length === 0 ? (
              <EmptyState icon={BookMarked} title="No books on loan" description="Reserve a book, collect it at the library desk, and its due date shows up here." action={{ label: "Browse the catalog", onClick: () => router.push("/catalog") }} className="border-0 py-8" />
            ) : (
              <ul className="divide-y">
                {activeLoans.slice(0, 4).map((l) => (
                  <li key={l.loan.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="w-11 shrink-0">
                      <BookCover book={l.book} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{l.book.title}</p>
                      <Progress
                        value={l.progress}
                        aria-label={`Loan period used for ${l.book.title}`}
                        indicatorClassName={l.status === "overdue" ? "bg-destructive" : l.daysLeft <= 3 ? "bg-amber-500" : "bg-emerald-500"}
                        className="mt-2 h-1.5 bg-muted"
                      />
                    </div>
                    <Badge variant={l.status === "overdue" ? "destructive" : l.daysLeft <= 3 ? "warning" : "secondary"} className="shrink-0">
                      {dueLabel(l.daysLeft)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle>In the queue</CardTitle>
            <Button asChild variant="ghost" size="sm" className="-mr-3">
              <Link href="/shelf?tab=waitlist">View all</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {queue.length === 0 ? (
              <EmptyState icon={Hourglass} title="Nothing reserved" description="Reserved books and waitlists appear here. Join a waitlist when every copy is out." action={{ label: "Find a book", onClick: () => router.push("/catalog") }} className="border-0 py-8" />
            ) : (
              <ul className="divide-y">
                {queue.slice(0, 4).map((q) => (
                  <li key={q.reservation.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="w-11 shrink-0">
                      <BookCover book={q.book} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{q.book.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {q.reservation.status === "ready"
                          ? "Ready to collect"
                          : q.estimate.estimatedDays
                            ? `About ${plural(q.estimate.estimatedDays, "day")} to wait`
                            : "Any day now"}
                      </p>
                    </div>
                    <Badge variant={q.reservation.status === "ready" ? "success" : "secondary"} className="shrink-0">
                      {q.reservation.status === "ready" ? "Ready" : `#${q.estimate.position}`}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {forSemester.length > 0 && (
        <section className="mt-10" aria-labelledby="sem-heading">
          <div className="mb-4 flex items-end justify-between gap-4">
            <h2 id="sem-heading" className="text-2xl font-semibold tracking-tight">
              {user.semester ? `For your ${ordinal(user.semester)} semester` : `For ${user.department} courses`}
            </h2>
            <Button asChild variant="ghost" size="sm">
              <Link href={`/catalog?scope=course&dept=${user.department}${user.semester ? `&sem=${user.semester}` : ""}`}>See all</Link>
            </Button>
          </div>
          <ul className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-3 md:mx-0 md:px-0">
            {forSemester.map((b) => (
              <li key={b.id} className="w-36 shrink-0 snap-start sm:w-40">
                <Link href={`/catalog?book=${b.id}`} className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <BookCover book={b} />
                  <p className="mt-2 line-clamp-2 font-display text-sm font-semibold leading-snug">{b.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{bookCourses(b)[0]?.title}</p>
                  <AvailabilityBadge book={b} className="mt-2" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10" aria-labelledby="picks-heading">
        <div className="mb-4 flex items-end justify-between gap-4">
          <h2 id="picks-heading" className="text-2xl font-semibold tracking-tight">
            Beyond the syllabus
          </h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/catalog?scope=general">Browse all</Link>
          </Button>
        </div>
        <ul className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-3 md:mx-0 md:px-0">
          {picks.map((b) => (
            <li key={b.id} className="w-36 shrink-0 snap-start sm:w-40">
              <Link href={`/catalog?book=${b.id}`} className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <BookCover book={b} />
                <p className="mt-2 line-clamp-2 font-display text-sm font-semibold leading-snug">{b.title}</p>
                <p className="truncate text-xs text-muted-foreground">{b.author.split(",")[0]}</p>
                <div className="mt-1 flex items-center gap-1">
                  <Stars value={b.ratingAverage} size={11} />
                </div>
                <AvailabilityBadge book={b} className="mt-2" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
