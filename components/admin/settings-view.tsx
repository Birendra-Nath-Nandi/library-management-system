"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarClock, GraduationCap, Loader2, RotateCcw } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useExtra } from "@/lib/extras-client";
import { callAction } from "@/store/useLibraryStore";
import { useAuth, useLibraryActions, useSettings } from "@/hooks/useLibrary";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { formatMoney } from "@/lib/format";
import { settingsSchema, type SettingsValues } from "@/lib/schemas";
import { MATERIAL_LABELS, MATERIALS } from "@/types/library";

interface FieldDef {
  name: "maxRenewals" | "holdWindowDays" | "dailyLateFee" | "fineBlockThreshold";
  label: string;
  hint: string;
  unit: string;
  step?: number;
}

const GROUPS: { title: string; description: string; fields: FieldDef[] }[] = [
  {
    title: "Renewals",
    description: "How often a member can extend a loan, where the kind of book allows it.",
    fields: [{ name: "maxRenewals", label: "Renewals per loan", hint: "Set to 0 to turn renewals off.", unit: "times" }],
  },
  {
    title: "Pickup and waitlist",
    description: "Books are collected at the library desk, never delivered.",
    fields: [{ name: "holdWindowDays", label: "Pickup window", hint: "How long a reserved book is kept at the desk before it goes to the next student.", unit: "days" }],
  },
  {
    title: "Late fees",
    description: "Charged in rupees for every day a book is overdue.",
    fields: [
      { name: "dailyLateFee", label: "Fine per day", hint: "Overdue starts the day after the due date.", unit: "₹ per day", step: 0.5 },
      { name: "fineBlockThreshold", label: "Borrowing blocked at", hint: "A member who owes this much or more can't reserve or borrow until they pay.", unit: "₹ owed", step: 1 },
    ],
  },
];

export function SettingsView() {
  const { settings } = useSettings();
  const actions = useLibraryActions();
  const { demoMode, user } = useAuth();
  const assistant = user?.staffRole === "assistant";
  const roll = useExtra<{ advance: number; graduate: number; unchanged: number }>("rollover", "", !assistant);
  const [rolling, setRolling] = useState(false);
  const [confirmRoll, setConfirmRoll] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [topping, setTopping] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isDirty },
  } = useForm<SettingsValues>({ resolver: zodResolver(settingsSchema), values: settings });

  const fee = watch("dailyLateFee");
  const policies = watch("policies");
  const indexOf = (group: "student" | "staff", material: string) => policies.findIndex((p) => p.group === group && p.material === material);

  async function onSubmit(v: SettingsValues) {
    const r = await actions.updateSettings(v);
    if (r.ok) {
      toast.success(r.message ?? "Saved");
      reset(r.data);
    } else toast.error(r.error);
  }

  return (
    <>
      <PageHeader
        title="Rules & settings"
        description="Changes apply to the whole library straight away."
        actions={
          <Button variant="outline" disabled={assistant} onClick={() => setConfirmReset(true)}>
            <RotateCcw /> Restore defaults
          </Button>
        }
      />

      {assistant && (
        <div role="status" className="mb-6 rounded-xl border bg-muted/50 p-4 text-sm">
          You are signed in as the library assistant. You can read the rules here, but only the librarian, Ms. Archana Dey, can change them.
        </div>
      )}
      {!assistant && roll.data && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl"><GraduationCap className="h-5 w-5" aria-hidden="true" /> New semester</CardTitle>
            <CardDescription>
              Each student&apos;s semester follows from their roll and registration numbers. When a new semester starts (January and July), update everyone at once. Students who have finished the 8th semester become alumni and keep their history.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-4">
            <p className="text-sm" aria-live="polite">
              {roll.data.advance + roll.data.graduate === 0 ? "All semesters are already up to date." : <><span className="font-semibold">{roll.data.advance}</span> students move up a semester and <span className="font-semibold">{roll.data.graduate}</span> graduate.</>}
            </p>
            <Button variant="outline" disabled={rolling || roll.data.advance + roll.data.graduate === 0} onClick={() => setConfirmRoll(true)}>
              {rolling ? <Loader2 className="animate-spin" /> : <GraduationCap />} Update semesters
            </Button>
          </CardContent>
        </Card>
      )}
      <ConfirmDialog
        open={confirmRoll}
        onOpenChange={setConfirmRoll}
        title="Update every student's semester?"
        description={roll.data ? `${roll.data.advance} students will move up a semester and ${roll.data.graduate} will become alumni. This cannot be undone from here.` : ""}
        confirmLabel="Update semesters"
        onConfirm={async () => {
          setConfirmRoll(false);
          setRolling(true);
          const r = await callAction("rolloverSemester", [true]);
          setRolling(false);
          if (r.ok) { toast.success(r.message ?? "Semesters updated"); setTimeout(() => window.location.reload(), 900); }
          else toast.error(r.error);
        }}
      />

      {demoMode && !assistant && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-xl">Demo data</CardTitle>
            <CardDescription>
              Replays the days since the demo&apos;s last activity (loans, returns, fines, reading-room visits) so the library looks current. Everything already there, including what you entered, stays as it is. Nothing is created for future dates. The demo also does this by itself each time the server starts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              disabled={topping}
              onClick={async () => {
                setTopping(true);
                const r = await actions.topUpDemo();
                setTopping(false);
                if (r.ok) toast.success(r.message ?? "Demo is up to date");
                else toast.error(r.error);
              }}
            >
              {topping ? <Loader2 className="animate-spin" /> : <CalendarClock />} Bring demo up to today
            </Button>
          </CardContent>
        </Card>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6 pb-24">
        <fieldset disabled={assistant} className="min-w-0 space-y-6 border-0 p-0">
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Borrowing limits</CardTitle>
            <CardDescription>How many of each kind of item a member can have at once, and for how many days. Set a limit of 0 to make a kind of item reading-room only.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-3 font-medium" rowSpan={2}>Kind of item</th>
                  <th className="px-3 py-2 text-center font-medium" colSpan={2}>Students</th>
                  <th className="px-3 py-2 text-center font-medium" colSpan={2}>Faculty and staff</th>
                  <th className="py-2 pl-3 text-center font-medium" rowSpan={2}>Renewable</th>
                </tr>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="px-3 py-1.5 text-center font-normal">Up to</th>
                  <th className="px-3 py-1.5 text-center font-normal">Days</th>
                  <th className="px-3 py-1.5 text-center font-normal">Up to</th>
                  <th className="px-3 py-1.5 text-center font-normal">Days</th>
                </tr>
              </thead>
              <tbody>
                {MATERIALS.map((m) => {
                  const si = indexOf("student", m), fi = indexOf("staff", m);
                  if (si < 0 || fi < 0) return null;
                  return (
                    <tr key={m} className="border-b last:border-0">
                      <th scope="row" className="py-2 pr-3 text-left font-medium">{MATERIAL_LABELS[m]}</th>
                      {[[si, "max"], [si, "days"], [fi, "max"], [fi, "days"]].map(([i, f]) => (
                        <td key={`${i}-${f}`} className="px-3 py-2 text-center">
                          <Input type="number" min={0} aria-label={`${MATERIAL_LABELS[m]}, ${i === si ? "students" : "staff"}, ${f === "max" ? "limit" : "days"}`} className="mx-auto h-9 w-20 text-center" {...register(`policies.${i as number}.${f as "max" | "days"}`, { valueAsNumber: true })} />
                        </td>
                      ))}
                      <td className="py-2 pl-3 text-center">
                        <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" aria-label={`${MATERIAL_LABELS[m]} can be renewed`} {...register(`policies.${si}.renewable`, { onChange: (e) => setValue(`policies.${fi}.renewable`, e.target.checked, { shouldDirty: true }) })} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>

        {GROUPS.map((g) => (
          <Card key={g.title}>
            <CardHeader>
              <CardTitle className="text-xl">{g.title}</CardTitle>
              <CardDescription>{g.description}</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {g.fields.map((f) => {
                const err = errors[f.name]?.message;
                return (
                  <div key={f.name} className="space-y-1.5">
                    <Label htmlFor={`s-${f.name}`}>{f.label}</Label>
                    <div className="flex items-center gap-2">
                      <Input id={`s-${f.name}`} type="number" inputMode="decimal" step={f.step ?? 1} min={0} aria-invalid={!!err} aria-describedby={`s-${f.name}-hint`} className="max-w-[8rem]" {...register(f.name, { valueAsNumber: true })} />
                      <span className="text-sm text-muted-foreground">{f.unit}</span>
                    </div>
                    {err ? (
                      <p role="alert" className="text-xs text-destructive">
                        {err}
                      </p>
                    ) : (
                      <p id={`s-${f.name}-hint`} className="text-xs text-muted-foreground">
                        {f.hint}
                      </p>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))}

        <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
          Example: a book kept 5 days past its due date costs {Number.isFinite(fee) ? formatMoney(fee * 5) : "..."}. Due dates move to the next day the library is open.
        </p>

        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t bg-background px-4 py-3 shadow-[0_-10px_16px_-12px_hsl(var(--foreground)/0.25)] md:bottom-0 md:left-[var(--sidebar-w)] md:px-8 md:transition-[left] md:duration-200">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {isDirty ? "You have unsaved changes." : "All changes saved."}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" disabled={!isDirty} onClick={() => reset(settings)}>
                Discard
              </Button>
              <Button type="submit" disabled={!isDirty}>
                Save rules
              </Button>
            </div>
          </div>
        </div>
        </fieldset>
      </form>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Restore the default rules?"
        description={`Students get 3 text books for 10 days, and the late fee is ${formatMoney(DEFAULT_SETTINGS.dailyLateFee)} a day. Your books, members and loans are not affected.`}
        confirmLabel="Restore defaults"
        cancelLabel="Cancel"
        onConfirm={async () => {
          const r = await actions.updateSettings({ ...DEFAULT_SETTINGS });
          if (r.ok) toast.success("Defaults restored");
          else toast.error(r.error);
        }}
      />
    </>
  );
}
