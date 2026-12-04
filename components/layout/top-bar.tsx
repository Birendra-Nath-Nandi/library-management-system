"use client";

import { Search } from "lucide-react";
import { QuickScan } from "@/components/admin/quick-scan";
import { Button } from "@/components/ui/button";
import { MobileMenu } from "@/components/layout/mobile-menu";
import { NotificationsPopover } from "@/components/layout/notifications-popover";
import { RoleSwitcher } from "@/components/layout/role-switcher";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import { useCommandPalette } from "@/components/layout/command-palette";
import { Logo } from "@/components/layout/logo";
import { useAuth } from "@/hooks/useLibrary";
import { ROLE_HOME } from "@/lib/constants";

export function TopBar() {
  const { role } = useAuth();
  const { setOpen } = useCommandPalette();

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/70 md:gap-3 md:px-8">
      <MobileMenu />
      {role && <Logo className="md:hidden [&>div]:hidden" href={ROLE_HOME[role]} />}

      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        className="ml-auto h-9 w-9 justify-center px-0 text-muted-foreground md:ml-0 md:w-full md:min-w-0 md:max-w-md md:shrink md:justify-start md:gap-2 md:px-3 md:font-normal"
        aria-label="Search books, members and actions"
        aria-keyshortcuts="Control+K Meta+K"
      >
        <Search aria-hidden="true" />
        <span className="hidden truncate md:inline">Search books, members, actions</span>
        <kbd className="pointer-events-none ml-auto hidden shrink-0 rounded border bg-muted px-1.5 py-0.5 font-sans text-[11px] font-medium lg:inline">
          Ctrl K
        </kbd>
      </Button>

      <div className="flex shrink-0 items-center gap-1 md:ml-auto">
        {role === "admin" && <QuickScan className="h-9 w-9 px-0 lg:w-auto lg:px-3" />}
        <RoleSwitcher />
        <NotificationsPopover />
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}
