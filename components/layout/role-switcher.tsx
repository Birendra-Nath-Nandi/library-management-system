"use client";

import { useRouter } from "next/navigation";
import { ChevronsUpDown, GraduationCap, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/useLibrary";
import type { DemoPersona } from "@/types/library";

/** Demo-only badge: swap between the librarian and member portals in one click. */
export function RoleSwitcher() {
  const router = useRouter();
  const { role, user, switchRole, demoMode } = useAuth();
  if (!role || !demoMode) return null;

  const persona: DemoPersona = role === "admin" ? "admin" : user?.tier === "Student" ? "member" : "faculty";
  const name = { admin: user?.staffRole === "assistant" ? "Library assistant" : "Librarian", member: "Student", faculty: "Faculty" }[persona];
  const Icon = { admin: ShieldCheck, member: GraduationCap, faculty: Users }[persona];

  async function handleChange(next: string) {
    const target = next as DemoPersona;
    if (target === persona) return;
    const result = await switchRole(target);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    router.push(result.data.redirectTo);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-9 gap-1.5 border-dashed px-2.5"
          aria-label={`Demo account: ${name}. Switch account`}
        >
          <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
          <span className="hidden text-xs font-semibold sm:inline">{name}</span>
          <ChevronsUpDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          Demo mode: switch account instantly
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={persona} onValueChange={handleChange}>
          <DropdownMenuRadioItem value="admin">
            <ShieldCheck className="mr-2 h-4 w-4" /> Librarian
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="member">
            <GraduationCap className="mr-2 h-4 w-4" /> Student
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="faculty">
            <Users className="mr-2 h-4 w-4" /> Faculty
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
