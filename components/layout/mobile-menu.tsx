"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Logo } from "@/components/layout/logo";
import { NAV } from "@/components/layout/nav-config";
import { NavLink } from "@/components/layout/sidebar";
import { useAuth } from "@/hooks/useLibrary";
import { ROLE_HOME } from "@/lib/constants";
import { initials } from "@/lib/utils";

/** Slide-over menu with every destination, for screens below 768px. */
export function MobileMenu() {
  const router = useRouter();
  const { user, role, logout } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user || !role) return null;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
          <Menu />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="flex w-[18rem] flex-col gap-0 p-0">
        <SheetHeader className="border-b p-4 text-left">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Navigate the library</SheetDescription>
          <Logo href={ROLE_HOME[role]} onNavigate={() => setOpen(false)} />
        </SheetHeader>
        <nav aria-label="Menu" className="flex-1 space-y-1 overflow-y-auto px-4 py-4">
          {NAV[role].all.map((item) => (
            <NavLink key={item.href} item={item} onNavigate={() => setOpen(false)} />
          ))}
        </nav>
        <div className="border-t p-4">
          <div className="mb-3 flex items-center gap-3">
            <Avatar className="h-9 w-9">
              <AvatarImage src={user.avatarUrl} alt="" />
              <AvatarFallback>{initials(user.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.memberCode}</p>
            </div>
          </div>
          <Button
            variant="outline"
            className="w-full"
            onClick={() => {
              setOpen(false);
              logout();
              router.replace("/login");
            }}
          >
            <LogOut /> Sign out
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
