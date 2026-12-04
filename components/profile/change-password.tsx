"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth, useLibraryActions } from "@/hooks/useLibrary";
import { changePasswordSchema, type ChangePasswordValues } from "@/lib/schemas";

const FIELDS = [
  { name: "current", label: "Current password", autoComplete: "current-password" },
  { name: "next", label: "New password", autoComplete: "new-password" },
  { name: "confirm", label: "Confirm new password", autoComplete: "new-password" },
] as const;

export function ChangePasswordCard() {
  const actions = useLibraryActions();
  const { mustChangePassword } = useAuth();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordValues>({ resolver: zodResolver(changePasswordSchema), defaultValues: { current: "", next: "", confirm: "" } });

  async function onSubmit(v: ChangePasswordValues) {
    const r = await actions.changePassword(v.current, v.next);
    if (r.ok) {
      toast.success(r.message ?? "Password changed");
      reset();
    } else toast.error(r.error);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Password</CardTitle>
        <CardDescription>Choose a password only you know. Other devices signed in to your account will be signed out.</CardDescription>
      </CardHeader>
      <CardContent>
        {mustChangePassword && (
          <p role="alert" className="mb-4 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm">
            Welcome! Choose your own password to start using the library. It&apos;s the only thing you need to do first.
          </p>
        )}
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {FIELDS.map((f) => (
            <div key={f.name} className="space-y-1.5">
              <Label htmlFor={`pw-${f.name}`}>{f.label}</Label>
              <Input id={`pw-${f.name}`} type="password" autoComplete={f.autoComplete} aria-invalid={!!errors[f.name]} {...register(f.name)} />
              {errors[f.name] && (
                <p role="alert" className="text-xs text-destructive">
                  {errors[f.name]?.message}
                </p>
              )}
            </div>
          ))}
          <Button type="submit" disabled={isSubmitting}>Change password</Button>
        </form>
      </CardContent>
    </Card>
  );
}
