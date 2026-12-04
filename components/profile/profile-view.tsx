"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { LogOut, Monitor, Moon, RotateCcw, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { ChangePasswordCard } from "@/components/profile/change-password";
import { PageHeader } from "@/components/shared/page-header";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmailCard } from "@/components/profile/email-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth, useLibraryActions } from "@/hooks/useLibrary";
import { getDepartment, ordinal } from "@/lib/academics";
import { initials } from "@/lib/utils";

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium">{value}</dd>
    </div>
  );
}

export function ProfileView() {
  const router = useRouter();
  const { user, logout, demoMode } = useAuth();
  const actions = useLibraryActions();
  const { theme, setTheme } = useTheme();
  const [confirmOpen, setConfirmOpen] = useState(false);

  if (!user) return null;

  const themes = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ] as const;

  return (
    <>
      <PageHeader title="Profile" description="Your account details and app preferences." />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center gap-4 space-y-0">
            <Avatar className="h-16 w-16">
              <AvatarImage src={user.avatarUrl} alt="" />
              <AvatarFallback className="text-lg">{initials(user.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <CardTitle className="truncate">{user.name}</CardTitle>
              <CardDescription className="truncate">{user.email}</CardDescription>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge variant="secondary">{user.role === "admin" ? "Librarian" : user.tier}</Badge>
                <Badge variant={user.status === "active" ? "success" : "destructive"}>
                  {user.status === "active" ? "Active" : "Suspended"}
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <Row label="Member ID" value={user.memberCode} />
              {user.department && <Row label="Department" value={getDepartment(user.department)?.name} />}
              {user.semester && <Row label="Semester" value={ordinal(user.semester)} />}
              {user.rollNo && <Row label="Roll number" value={user.rollNo} />}
              {user.regNo && <Row label="Registration number" value={user.regNo} />}
              <Row label="Joined" value={format(new Date(user.joinedAt), "d MMM yyyy")} />
              <Row label="Phone" value={user.phone || "Not provided"} />
              {user.role === "member" && <Row label="Yearly reading goal" value={`${user.annualReadingGoal} books`} />}
            </dl>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <ChangePasswordCard />
          {user.role === "member" && <EmailCard email={user.email} />}
          <Card>
            <CardHeader>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>Choose how the library looks on this device.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-3 gap-2">
              {themes.map(({ value, label, icon: Icon }) => (
                <Button
                  key={value}
                  variant={theme === value ? "default" : "outline"}
                  aria-pressed={theme === value}
                  onClick={() => setTheme(value)}
                  className="flex-col gap-1 py-6 h-auto"
                >
                  <Icon />
                  {label}
                </Button>
              ))}
            </CardContent>
          </Card>

          <Card id="demo-tools" className="scroll-mt-24">
            <CardHeader>
              <CardTitle>{demoMode ? "Demo tools" : "Session"}</CardTitle>
              <CardDescription>
                {demoMode ? "This is a demo library with sample data. Reset it to start again from the sample data." : "Sign out of the library on this device."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 sm:flex-row">
              {demoMode && user.role === "admin" && (
                <Button variant="outline" onClick={() => setConfirmOpen(true)}>
                  <RotateCcw /> Reset demo data
                </Button>
              )}
              <Button
                variant="ghost"
                onClick={() => {
                  logout();
                  router.replace("/login");
                }}
              >
                <LogOut /> Sign out
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset all demo data?</DialogTitle>
            <DialogDescription>
              Loans, fines, reviews, new books and new members will be replaced with the original sample data. You stay signed in.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Keep my data
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                setConfirmOpen(false);
                const r = await actions.resetDemoData();
                if (r.ok) toast.success("Demo data reset");
                else toast.error(r.error);
              }}
            >
              Reset data
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
