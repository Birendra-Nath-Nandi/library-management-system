"use client";

import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLibraryActions } from "@/hooks/useLibrary";
import { getDepartment, ordinal, SEMESTERS } from "@/lib/academics";
import { guessGender } from "@/lib/names";
import { currentSemester, defaultPasswordFromDob, parseRoll, parseStudentNumbers } from "@/lib/makaut";
import { cn } from "@/lib/utils";
import { MEMBERSHIP_TIERS, type MembershipTier, type User } from "@/types/library";

const memberSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(60),
    email: z.string().trim().max(160),
    phone: z.string().trim().max(20, "Phone number is too long"),
    tier: z.enum(["Student", "Faculty", "Staff"]),
    semester: z.number().int().min(1).max(8).nullable(),
    rollNo: z.string().trim().max(30),
    regNo: z.string().trim().max(30),
    dob: z.string().trim().max(20),
    gender: z.enum(["male", "female"]),
    annualReadingGoal: z.number({ invalid_type_error: "Enter a number" }).int().min(1, "At least 1 book").max(365, "At most 365 books"),
  })
  .superRefine((v, ctx) => {
    if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) ctx.addIssue({ code: "custom", path: ["email"], message: "Enter a valid email address" });
    if (v.tier === "Student") {
      const nums = parseStudentNumbers(v.rollNo, v.regNo);
      if (typeof nums === "string") ctx.addIssue({ code: "custom", path: [parseRoll(v.rollNo) === undefined || typeof parseRoll(v.rollNo) === "string" ? "rollNo" : "regNo"], message: nums });
    } else if (!v.email) ctx.addIssue({ code: "custom", path: ["email"], message: "Email is required" });
  });
type MemberValues = z.infer<typeof memberSchema>;

function Field({ label, htmlFor, error, className, children }: { label: string; htmlFor: string; error?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function MemberForm({ user, onDone, onCreated }: { user?: User; onDone: () => void; onCreated?: (r: { user: User; tempPassword: string }) => void }) {
  const actions = useLibraryActions();
  const {
    register,
    control,
    watch,
    setValue,
    getFieldState,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<MemberValues>({
    resolver: zodResolver(memberSchema),
    defaultValues: user
      ? {
          name: user.name,
          email: user.email,
          phone: user.phone,
          tier: user.tier,
          semester: user.semester,
          rollNo: user.rollNo,
          regNo: user.regNo,
          dob: "",
          gender: user.gender,
          annualReadingGoal: user.annualReadingGoal,
        }
      : { name: "", email: "", phone: "", tier: "Student", semester: null, rollNo: "", regNo: "", dob: "", gender: "male", annualReadingGoal: 12 },
  });
  const nameValue = watch("name");
  useEffect(() => {
    if (!user && !getFieldState("gender").isDirty && nameValue.trim().split(/\s+/)[0].length > 2) setValue("gender", guessGender(nameValue));
  }, [nameValue, user, setValue, getFieldState]);
  const tier = watch("tier");
  const isStudent = tier === "Student";
  const [roll, reg] = watch(["rollNo", "regNo"]);
  const nums = isStudent && roll && reg ? parseStudentNumbers(roll, reg) : null;
  const derived = nums && typeof nums !== "string" ? nums : null;
  const derivedSem = derived ? currentSemester(derived.admissionYear, derived.lateral) : null;

  async function onSubmit(v: MemberValues) {
    const fields = {
      name: v.name,
      email: v.email,
      phone: v.phone,
      tier: v.tier as MembershipTier,
      department: null,
      semester: isStudent ? v.semester : null,
      rollNo: isStudent ? v.rollNo : "",
      regNo: isStudent ? v.regNo : "",
      dob: v.dob,
      gender: v.gender,
      annualReadingGoal: v.annualReadingGoal,
    };
    if (!user) {
      if (isStudent && !defaultPasswordFromDob(v.dob)) {
        setError("dob", { message: "Enter a valid birth date" });
        return;
      }
      const created = await actions.addMember(fields);
      if (!created.ok) {
        toast.error(created.error);
        return;
      }
      onCreated?.(created.data);
      return;
    }
    const { dob: _dob, ...patch } = fields;
    const r = await actions.updateMember(user.id, patch as never);
    if (!r.ok) {
      toast.error(r.error);
      return;
    }
    toast.success(r.message ?? "Saved");
    onDone();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-1 min-h-0 flex-1 gap-4 overflow-y-auto px-5 py-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="mf-name" error={errors.name?.message}>
          <Input id="mf-name" aria-invalid={!!errors.name} {...register("name")} />
        </Field>
        <Field label="Gender" htmlFor="mf-gender">
          <Controller
            control={control}
            name="gender"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="mf-gender"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="male">Male</SelectItem>
                  <SelectItem value="female">Female</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field label={isStudent ? "Email (optional)" : "Email"} htmlFor="mf-email" error={errors.email?.message}>
          <Input id="mf-email" type="email" aria-invalid={!!errors.email} {...register("email")} />
        </Field>
        <Field label="Phone" htmlFor="mf-phone" error={errors.phone?.message}>
          <Input id="mf-phone" type="tel" placeholder="+91 98765 43210" {...register("phone")} />
        </Field>
        <Field label="Member type" htmlFor="mf-tier">
          <Controller
            control={control}
            name="tier"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="mf-tier">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MEMBERSHIP_TIERS.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        {isStudent && (
          <>
            <Field label="University roll number" htmlFor="mf-roll" error={errors.rollNo?.message}>
              <Input id="mf-roll" inputMode="numeric" placeholder="11 digits, e.g. 15800123028" aria-invalid={!!errors.rollNo} {...register("rollNo")} />
            </Field>
            <Field label="Registration number" htmlFor="mf-reg" error={errors.regNo?.message}>
              <Input id="mf-reg" inputMode="numeric" placeholder="12 digits, e.g. 231580110029" aria-invalid={!!errors.regNo} {...register("regNo")} />
            </Field>
            {!user && (
              <Field label="Date of birth" htmlFor="mf-dob" error={errors.dob?.message}>
                <Input id="mf-dob" type="date" aria-invalid={!!errors.dob} {...register("dob")} />
              </Field>
            )}
            <Field label="Semester (leave as is unless the student is held back)" htmlFor="mf-sem" error={errors.semester?.message}>
              <Controller
                control={control}
                name="semester"
                render={({ field }) => (
                  <Select value={field.value ? String(field.value) : "auto"} onValueChange={(v) => field.onChange(v === "auto" ? null : Number(v))}>
                    <SelectTrigger id="mf-sem">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">{derivedSem ? `Automatic: ${ordinal(derivedSem)} semester` : "Automatic, from the roll number"}</SelectItem>
                      {SEMESTERS.map((s) => (
                        <SelectItem key={s} value={String(s)}>
                          {ordinal(s)} semester
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            {derived && (
              <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground sm:col-span-2">
                {getDepartment(derived.department)?.name}, admitted {derived.admissionYear} ({derived.lateral ? "lateral entry" : "regular entry"}).
                {!user && " The first password is the birth date as DDMMYYYY; the student must change it at first sign-in."}
              </p>
            )}
          </>
        )}
        <Field label="Yearly reading goal (books)" htmlFor="mf-goal" error={errors.annualReadingGoal?.message}>
          <Input id="mf-goal" type="number" inputMode="numeric" min={1} aria-invalid={!!errors.annualReadingGoal} {...register("annualReadingGoal", { valueAsNumber: true })} />
        </Field>
      </div>
      <div className="pb-safe flex shrink-0 justify-end gap-2 border-t px-5 pt-3 [--pb-base:0.75rem]">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit">{user ? "Save changes" : "Enrol and create card"}</Button>
      </div>
    </form>
  );
}
