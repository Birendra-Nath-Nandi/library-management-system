"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createColumnHelper } from "@tanstack/react-table";
import { ChevronLeft, ChevronRight, Pencil, Search, Upload, ShieldCheck, ShieldOff, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { ImportDialog } from "@/components/admin/import-dialog";
import { EnrolmentCard } from "@/components/admin/enrolment-card";
import { MemberForm } from "@/components/admin/member-form";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { ResponsiveOverlay } from "@/components/shared/responsive-overlay";
import { ResponsiveTable } from "@/components/shared/responsive-table";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMemberRows, type MemberRow } from "@/hooks/useAdmin";
import { useLibraryActions } from "@/hooks/useLibrary";
import { useLibraryStore } from "@/store/useLibraryStore";
import { DEPARTMENTS, getDepartment, ordinal } from "@/lib/academics";
import { dueLabel, formatDate, formatMoney, plural } from "@/lib/format";
import { daysUntilDue } from "@/lib/rules";
import { parseReg } from "@/lib/makaut";
import { initials } from "@/lib/utils";
import type { User } from "@/types/library";

const col = createColumnHelper<MemberRow>();

function deptLine(r: MemberRow) {
  const { user } = r;
  if (!user.department) return user.tier;
  return `${getDepartment(user.department)?.short ?? user.department}${user.semester ? ` · ${ordinal(user.semester)} sem` : ""}`;
}

function StatusBadge({ r }: { r: MemberRow }) {
  if (r.user.status === "suspended") return <Badge variant="destructive">Suspended</Badge>;
  if (r.overdue > 0) return <Badge variant="warning">{r.overdue} overdue</Badge>;
  return <Badge variant="success">Active</Badge>;
}

function Person({ r }: { r: MemberRow }) {
  return (
    <span className="flex min-w-0 items-center gap-3 text-left">
      <Avatar className="h-9 w-9 shrink-0">
        <AvatarImage src={r.user.avatarUrl} alt="" />
        <AvatarFallback>{initials(r.user.name)}</AvatarFallback>
      </Avatar>
      <span className="min-w-0">
        <span className="block truncate font-medium">{r.user.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{[r.user.memberCode, r.user.rollNo].filter(Boolean).join(" · ")}</span>
      </span>
    </span>
  );
}

function MemberDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const actions = useLibraryActions();
  const rows = useMemberRows();
  const books = useLibraryStore((s) => s.books);
  const loans = useLibraryStore((s) => s.loans);
  const reservations = useLibraryStore((s) => s.reservations);
  const fines = useLibraryStore((s) => s.fines);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const row = rows.find((r) => r.user.id === id);
  if (!row) return null;
  const { user } = row;
  const suspended = user.status === "suspended";
  const bookTitle = (bid: string | null) => books.find((b) => b.id === bid)?.title ?? "A removed book";
  const active = loans.filter((l) => l.userId === id && !l.returnedAt);
  const pickups = reservations.filter((r) => r.userId === id && r.status === "ready");
  const pending = fines.filter((f) => f.userId === id && f.status === "pending");

  if (editing) return <MemberForm user={user} onDone={() => setEditing(false)} />;

  return (
    <>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-4">
        <div className="flex items-center gap-4">
          <Avatar className="h-14 w-14">
            <AvatarImage src={user.avatarUrl} alt="" />
            <AvatarFallback>{initials(user.name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate font-display text-xl font-semibold">{user.name}</p>
            <p className="truncate text-sm text-muted-foreground">{user.email}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <StatusBadge r={row} />
              <Badge variant="outline">{user.tier}</Badge>
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
          {[
            ["Member ID", user.memberCode],
            ["Department", user.department ? getDepartment(user.department)?.name ?? user.department : "Not applicable"],
            ["Semester", user.semester ? `${ordinal(user.semester)} semester` : "Not applicable"],
            ["Roll number", user.rollNo || "Not applicable"],
            ...(user.regNo ? [["Registration number", user.regNo]] : []),
            ["Phone", user.phone || "Not provided"],
            ["Member since", formatDate(user.joinedAt)],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>

        <section aria-labelledby="md-loans">
          <h3 id="md-loans" className="mb-2 font-display text-lg font-semibold">
            On loan ({active.length})
          </h3>
          {active.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing borrowed right now.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {active.map((l) => {
                const left = daysUntilDue(l);
                return (
                  <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                    <span className="min-w-0 truncate">{bookTitle(l.bookId)}</span>
                    <Badge variant={left < 0 ? "destructive" : left <= 3 ? "warning" : "secondary"} className="shrink-0">
                      {dueLabel(left)}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {pickups.length > 0 && (
          <section aria-labelledby="md-pick">
            <h3 id="md-pick" className="mb-2 font-display text-lg font-semibold">
              Waiting at the desk ({pickups.length})
            </h3>
            <ul className="divide-y rounded-lg border">
              {pickups.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <span className="min-w-0 truncate">{bookTitle(r.bookId)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{r.holdExpiresAt ? `Until ${formatDate(r.holdExpiresAt)}` : "No deadline"}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="md-fines">
          <h3 id="md-fines" className="mb-2 font-display text-lg font-semibold">
            Fines
          </h3>
          {pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">No unpaid fines.</p>
          ) : (
            <div className="rounded-lg border p-3 text-sm">
              <p>
                <span className="font-semibold text-destructive">{formatMoney(row.unpaidFines)}</span> owed across {plural(pending.length, "fine")}.
              </p>
              <Button asChild size="sm" variant="outline" className="mt-2">
                <Link href="/admin/circulation?tab=fines" onClick={onClose}>
                  Collect at the circulation desk
                </Link>
              </Button>
            </div>
          )}
        </section>
      </div>

      <div className="pb-safe flex shrink-0 flex-wrap justify-end gap-2 border-t px-5 pt-3 [--pb-base:0.75rem]">
        <Button variant="outline" onClick={() => setEditing(true)}>
          <Pencil /> Edit details
        </Button>
        <Button variant={suspended ? "default" : "destructive"} onClick={() => setConfirm(true)}>
          {suspended ? <ShieldCheck /> : <ShieldOff />} {suspended ? "Reactivate" : "Suspend"}
        </Button>
      </div>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={suspended ? `Reactivate ${user.name}?` : `Suspend ${user.name}?`}
        description={
          suspended
            ? "They will be able to reserve and borrow books again."
            : "They won't be able to reserve, borrow or renew books until you reactivate the account. Books already on loan stay on their record."
        }
        confirmLabel={suspended ? "Reactivate" : "Suspend"}
        cancelLabel="Cancel"
        destructive={!suspended}
        onConfirm={async () => {
          const r = await actions.setMemberStatus(user.id, suspended ? "active" : "suspended");
          if (r.ok) toast.success(r.message ?? "Updated");
          else toast.error(r.error);
        }}
      />
    </>
  );
}

export function MembersView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const rows = useMemberRows();
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("all");
  const [status, setStatus] = useState("all");
  const [semester, setSemester] = useState("all");
  const [entry, setEntry] = useState("all");
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(0);
  const [importing, setImporting] = useState(false);
  const openId = params.get("member");
  const enrolling = params.get("new") === "1";
  const [enrolled, setEnrolled] = useState<{ user: User; tempPassword: string } | null>(null);

  const open = useCallback((id: string) => router.replace(`${pathname}?member=${id}`, { scroll: false }), [router, pathname]);
  const close = useCallback(() => router.replace(pathname, { scroll: false }), [router, pathname]);
  const startEnrolment = useCallback(() => {
    setEnrolled(null);
    router.replace(`${pathname}?new=1`, { scroll: false });
  }, [router, pathname]);

  const PAGE = 25;
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = rows.filter((r) => {
      const hay = `${r.user.name} ${r.user.email} ${r.user.memberCode} ${r.user.rollNo} ${r.user.regNo}`.toLowerCase();
      if (!needle.every((t) => hay.includes(t))) return false;
      if (dept !== "all" && r.user.department !== dept) return false;
      if (semester !== "all") {
        const sem = r.user.semester ?? 0;
        if (semester.startsWith("y") ? Math.ceil(sem / 2) !== Number(semester.slice(1)) : sem !== Number(semester)) return false;
      }
      if (entry !== "all") {
        const reg = r.user.tier === "Student" ? parseReg(r.user.regNo) : null;
        const lateral = !!reg && typeof reg !== "string" && reg.lateral;
        if (entry === "lateral" ? !lateral : lateral || r.user.tier !== "Student") return false;
      }
      if (status === "suspended" && r.user.status !== "suspended") return false;
      if (status === "overdue" && r.overdue === 0) return false;
      if (status === "fines" && r.unpaidFines === 0) return false;
      return true;
    });
    const by: Record<string, (a: MemberRow, b: MemberRow) => number> = {
      name: (a, b) => a.user.name.localeCompare(b.user.name),
      semester: (a, b) => (a.user.semester ?? 0) - (b.user.semester ?? 0) || a.user.name.localeCompare(b.user.name),
      roll: (a, b) => a.user.rollNo.localeCompare(b.user.rollNo),
      fines: (a, b) => b.unpaidFines - a.unpaidFines || a.user.name.localeCompare(b.user.name),
      loans: (a, b) => b.activeLoans - a.activeLoans || a.user.name.localeCompare(b.user.name),
    };
    return list.sort(by[sort]);
  }, [rows, q, dept, status, semester, entry, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const safePage = Math.min(page, pages - 1);
  const shown = useMemo(() => filtered.slice(safePage * PAGE, safePage * PAGE + PAGE), [filtered, safePage]);
  const columns = useMemo(
    () => [
      col.display({ id: "member", header: "Member", cell: (c) => <Person r={c.row.original} /> }),
      col.display({ id: "dept", header: "Department", cell: (c) => deptLine(c.row.original) }),
      col.display({ id: "loans", header: "On loan", cell: (c) => c.row.original.activeLoans }),
      col.display({
        id: "fines",
        header: "Unpaid fines",
        cell: (c) => (c.row.original.unpaidFines > 0 ? <span className="font-semibold text-destructive">{formatMoney(c.row.original.unpaidFines)}</span> : <span className="text-muted-foreground">None</span>),
      }),
      col.display({ id: "status", header: "Status", cell: (c) => <StatusBadge r={c.row.original} /> }),
    ],
    []
  );

  return (
    <>
      <PageHeader
        title="Members"
        description="Students, faculty and staff who use the central library."
        actions={
          <>
            <Button variant="outline" onClick={() => setImporting(true)}>
              <Upload /> Import CSV
            </Button>
            <Button onClick={startEnrolment}>
              <UserPlus /> Enrol student
            </Button>
          </>
        }
      />

      <ImportDialog kind="students" open={importing} onOpenChange={setImporting} />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search members" aria-label="Search members" className="h-10 pl-9" />
        </div>
        <Select value={dept} onValueChange={(v) => { setDept(v); setPage(0); }}>
          <SelectTrigger className="h-10 sm:w-44 lg:w-52" aria-label="Filter by department">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All departments</SelectItem>
            {DEPARTMENTS.map((d) => (
              <SelectItem key={d.code} value={d.code}>
                {d.short} · {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(0); }}>
          <SelectTrigger className="h-10 sm:w-44" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Everyone</SelectItem>
            <SelectItem value="overdue">Has overdue books</SelectItem>
            <SelectItem value="fines">Owes fines</SelectItem>
            <SelectItem value="suspended">Suspended</SelectItem>
          </SelectContent>
        </Select>
        <Select value={semester} onValueChange={(v) => { setSemester(v); setPage(0); }}>
          <SelectTrigger className="h-10 sm:w-40" aria-label="Filter by year or semester">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All years</SelectItem>
            {[1, 2, 3, 4].map((y) => (
              <SelectItem key={y} value={`y${y}`}>
                {ordinal(y)} year
              </SelectItem>
            ))}
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <SelectItem key={n} value={String(n)}>
                {ordinal(n)} semester
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={entry} onValueChange={(v) => { setEntry(v); setPage(0); }}>
          <SelectTrigger className="h-10 sm:w-36" aria-label="Filter by entry type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any entry</SelectItem>
            <SelectItem value="regular">Regular entry</SelectItem>
            <SelectItem value="lateral">Lateral entry</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={setSort}>
          <SelectTrigger className="h-10 sm:w-40" aria-label="Sort members">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="name">Sort: name</SelectItem>
            <SelectItem value="semester">Sort: semester</SelectItem>
            <SelectItem value="roll">Sort: roll number</SelectItem>
            <SelectItem value="loans">Sort: books out</SelectItem>
            <SelectItem value="fines">Sort: fines owed</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No members match"
          description="Try a different name or roll number, or clear the filters."
          action={{
            label: "Clear filters",
            onClick: () => {
              setQ("");
              setDept("all");
              setStatus("all");
              setSemester("all");
              setEntry("all");
              setPage(0);
            },
          }}
        />
      ) : (
        <ResponsiveTable
          label="Members"
          data={shown}
          columns={columns}
          getRowId={(r) => r.user.id}
          onRowClick={(r) => open(r.user.id)}
          renderCard={(r) => (
            <button type="button" onClick={() => open(r.user.id)} className="flex w-full flex-col gap-3 rounded-xl border bg-card p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Person r={r} />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span>{deptLine(r)}</span>
                <span>{plural(r.activeLoans, "book")} out</span>
                {r.unpaidFines > 0 && <span className="font-medium text-destructive">{formatMoney(r.unpaidFines)} owed</span>}
                <span className="ml-auto"><StatusBadge r={r} /></span>
              </div>
            </button>
          )}
        />
      )}
      {filtered.length > 0 && (
        <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
          <span aria-live="polite">
            {safePage * PAGE + 1}–{Math.min(filtered.length, safePage * PAGE + PAGE)} of {filtered.length.toLocaleString("en-IN")} members
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} aria-label="Previous page">
              <ChevronLeft /> Previous
            </Button>
            <span className="tabular-nums">
              {safePage + 1} / {pages}
            </span>
            <Button variant="outline" size="sm" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)} aria-label="Next page">
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      )}

      <ResponsiveOverlay open={!!openId && rows.some((r) => r.user.id === openId)} onOpenChange={(o) => !o && close()} title="Member details" description="Loans, fines and account status" widthClass="max-w-xl">
        {openId && <MemberDetail key={openId} id={openId} onClose={close} />}
      </ResponsiveOverlay>

      <ResponsiveOverlay
        open={enrolling}
        onOpenChange={(o) => {
          if (!o) {
            setEnrolled(null);
            close();
          }
        }}
        title={enrolled ? "Library card ready" : "Enrol a student"}
        description={enrolled ? "Print the card and hand over the sign-in details" : "Creates the account and library card. Students can't sign themselves up."}
        widthClass="max-w-xl"
      >
        {enrolling &&
          (enrolled ? (
            <EnrolmentCard
              user={enrolled.user}
              tempPassword={enrolled.tempPassword}
              onDone={() => {
                setEnrolled(null);
                close();
              }}
            />
          ) : (
            <MemberForm onDone={close} onCreated={setEnrolled} />
          ))}
      </ResponsiveOverlay>
    </>
  );
}
