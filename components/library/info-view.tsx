"use client";

import { CalendarDays, Clock, Mail, MapPin, Phone, ScrollText } from "lucide-react";
import { NoticesCard } from "@/components/library/notices-card";
import { RequestBook } from "@/components/library/request-book";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth, useSettings } from "@/hooks/useLibrary";
import type { Material } from "@/types/library";

const KINDS: { id: Material; label: string }[] = [
  { id: "text", label: "Text books" },
  { id: "book_bank", label: "Book bank" },
  { id: "reference", label: "Reference books" },
  { id: "question_paper", label: "Question papers and syllabus" },
];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const hour = (h: number) => `${h > 12 ? h - 12 : h}:00 ${h >= 12 ? "pm" : "am"}`;
const length = (d: number) => (d === 1 ? "1 day (return the same day)" : d % 30 === 0 && d >= 60 ? `${d} days (about ${d / 30} months)` : `${d} days`);

export function LibraryInfoView() {
  const { settings } = useSettings();
  const { user } = useAuth();
  const faculty = user && user.tier !== "Student";
  const group = faculty ? "staff" : "student";
  const open = DAYS.filter((_, i) => !settings.closedWeekdays.includes(i));
  const today = new Date().toISOString().slice(0, 10);
  const holidays = settings.holidays.filter((h) => h.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);

  return (
    <>
      <PageHeader title="Library info" description="Opening hours, borrowing rules, contacts and how to ask for a book." />
      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="space-y-5 lg:col-span-2"><NoticesCard /></div>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-xl"><Clock className="h-5 w-5" aria-hidden="true" /> Opening hours</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p><span className="font-medium">{hour(settings.openHour)} to {hour(settings.closeHour)}</span>, {open[0]} to {open[open.length - 1]}.</p>
            <p className="text-muted-foreground">Closed on {settings.closedWeekdays.map((d) => DAYS[d]).join(", ")} and on holidays. The reading room has 150 seats.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-xl"><MapPin className="h-5 w-5" aria-hidden="true" /> Find us</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p>MIT Central Library, Mallabhum Institute of Technology, Bishnupur, Bankura, West Bengal.</p>
            <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> <a className="underline underline-offset-2" href="mailto:librarian@mitbishnupur.ac.in">librarian@mitbishnupur.ac.in</a></p>
            <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> <a className="underline underline-offset-2" href="mailto:pbarik@mitbishnupur.ac.in">pbarik@mitbishnupur.ac.in</a></p>
            <p className="flex items-center gap-2 text-muted-foreground"><Phone className="h-4 w-4" aria-hidden="true" /> Ask at the issue desk.</p>
            <p className="text-muted-foreground">Librarian: Ms. Archana Dey. Library assistant: Ms. Puja Barik.</p>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl"><ScrollText className="h-5 w-5" aria-hidden="true" /> What you can borrow</CardTitle>
            <CardDescription>{faculty ? "Rules for faculty and staff." : "Rules for students."} Departmental library books are for reading in the department only.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full min-w-[420px] text-sm">
                <thead className="bg-muted/60"><tr><th className="px-3 py-2 text-left font-medium">Kind</th><th className="px-3 py-2 text-right font-medium">At a time</th><th className="px-3 py-2 text-left font-medium">For</th><th className="px-3 py-2 text-left font-medium">Renewals</th></tr></thead>
                <tbody>
                  {KINDS.map((k) => {
                    const p = settings.policies.find((x) => x.group === group && x.material === k.id);
                    return (
                      <tr key={k.id} className="border-t">
                        <td className="px-3 py-2 font-medium">{k.label}</td>
                        {p && p.max > 0 ? (<><td className="px-3 py-2 text-right tabular-nums">{p.max}</td><td className="px-3 py-2">{length(p.days)}</td><td className="px-3 py-2">{p.renewable ? `Up to ${settings.maxRenewals}` : "None"}</td></>) : <td colSpan={3} className="px-3 py-2 text-muted-foreground">Not lent to {faculty ? "faculty and staff" : "students"}.</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
              <li>Late fine: ₹{settings.dailyLateFee} for each day a book is overdue. Borrowing stops when unpaid fines reach ₹{settings.fineBlockThreshold}.</li>
              <li>A book you reserved is held for {settings.holdWindowDays} days after it is ready. Collect it at the desk.</li>
              <li>Lost or damaged books must be replaced or paid for. Speak to the librarian.</li>
            </ul>
          </CardContent>
        </Card>

        {holidays.length > 0 && (
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="flex items-center gap-2 text-xl"><CalendarDays className="h-5 w-5" aria-hidden="true" /> Coming holidays</CardTitle><CardDescription>The library is closed on these days.</CardDescription></CardHeader>
            <CardContent>
              <ul className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                {holidays.map((h) => <li key={h.date} className="flex justify-between gap-3 border-b py-1.5"><span>{h.name}</span><span className="tabular-nums text-muted-foreground">{new Date(`${h.date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</span></li>)}
              </ul>
            </CardContent>
          </Card>
        )}

        {user?.role === "member" && <div className="lg:col-span-2"><RequestBook /></div>}
      </div>
    </>
  );
}
