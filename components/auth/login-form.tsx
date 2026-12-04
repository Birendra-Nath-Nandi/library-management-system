"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { GraduationCap, Loader2, ShieldCheck, Users } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { PasswordField, TextField } from "@/components/auth/fields";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/hooks/useLibrary";
import { DEMO_STUDENT_PASSWORD, DEMO_STUDENT_ROLL, ROLE_HOME } from "@/lib/constants";
import { loginSchema, type LoginValues } from "@/lib/schemas";
import type { DemoPersona } from "@/types/library";

/** Only allow same-site relative redirects. */
function safeNext(raw: string | null): string | null {
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : null;
}

export function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const { login, switchRole, demoMode } = useAuth();
  const [redirecting, setRedirecting] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: LoginValues) {
    const result = await login(values.email, values.password);
    if (!result.ok) {
      setError("root", { message: result.error });
      return;
    }
    toast.success(result.message ?? "Signed in");
    setRedirecting(true);
    router.replace(next ?? ROLE_HOME[result.data.role]);
  }

  async function demo(role: DemoPersona) {
    const result = await switchRole(role);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Signed in");
    setRedirecting(true);
    router.replace(result.data.redirectTo);
  }

  return (
    <div className="w-full max-w-sm">
      <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Sign in</h1>
      <p className="mt-2 text-sm text-muted-foreground">Use your library account to borrow, renew and manage loans.</p>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-8 space-y-4">
        <TextField
          id="email"
          label="Roll number or email"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Students: 11-digit roll number"
          error={errors.email?.message}
          {...register("email")}
        />
        <PasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register("password")}
        />
        {errors.root?.message && (
          <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {errors.root.message}
          </p>
        )}
        <Button type="submit" className="w-full" size="lg" disabled={redirecting || isSubmitting}>
          {(redirecting || isSubmitting) && <Loader2 className="animate-spin" />}
          Sign in
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Students sign in with their university roll number. Your first password is your birth date as DDMMYYYY, and you will be asked to change it. New here? Ask at the library desk to be enrolled.
      </p>

      {demoMode && (
        <>
      <div className="mt-8 flex items-center gap-3">
        <Separator className="flex-1" />
        <span className="text-xs text-muted-foreground">Demo access</span>
        <Separator className="flex-1" />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <Button type="button" variant="outline" onClick={() => demo("admin")} disabled={redirecting}>
          <ShieldCheck /> Librarian
        </Button>
        <Button type="button" variant="outline" onClick={() => demo("member")} disabled={redirecting}>
          <GraduationCap /> Student
        </Button>
        <Button type="button" variant="outline" onClick={() => demo("faculty")} disabled={redirecting}>
          <Users /> Faculty
        </Button>
      </div>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        Librarian: librarian@mitbishnupur.ac.in / admin123. Student: {DEMO_STUDENT_ROLL} / {DEMO_STUDENT_PASSWORD} (roll number / birth date).
      </p>
        </>
      )}
    </div>
  );
}
