"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Logo } from "@/components/layout/logo";
import { NAV, isActive, type NavItem } from "@/components/layout/nav-config";
import { ROLE_HOME } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { Role } from "@/types/library";

export function NavLink({
  item,
  collapsed = false,
  onNavigate,
}: {
  item: NavItem;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const active = isActive(pathname, item.href);
  const link = (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        // The icon sits at the same x in both states, so it never moves while the sidebar resizes
        "relative flex h-10 items-center gap-3 rounded-md px-[0.925rem] text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
      )}
    >
      {/* spine marker */}
      <span
        aria-hidden="true"
        className={cn(
          "absolute -left-3 top-2 h-6 w-1 rounded-r-full bg-primary transition-opacity",
          active ? "opacity-100" : "opacity-0"
        )}
      />
      <item.icon className="h-[1.15rem] w-[1.15rem] shrink-0" aria-hidden="true" />
      <span className={cn("truncate whitespace-nowrap transition-opacity duration-150", collapsed ? "opacity-0" : "delay-100")}>{item.label}</span>
    </Link>
  );

  if (!collapsed) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
}

export function Sidebar({
  role,
  collapsed,
  onToggle,
}: {
  role: Role;
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <aside
      aria-label="Primary"
      className={cn(
        "fixed inset-y-0 left-0 z-30 hidden w-[var(--sidebar-w)] flex-col overflow-hidden border-r bg-card transition-[width] duration-200 md:flex"
      )}
    >
      <div className="flex h-14 shrink-0 items-center border-b px-[1.125rem]">
        <Logo collapsed={collapsed} href={ROLE_HOME[role]} />
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto overflow-x-hidden px-3 py-4">
        {NAV[role].all.map((item) => (
          <NavLink key={item.href} item={item} collapsed={collapsed} />
        ))}
      </nav>
      <div className="shrink-0 border-t p-3">
        <Button
          variant="ghost"
          onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          className="h-10 w-full justify-start gap-3 overflow-hidden px-[0.925rem] text-muted-foreground"
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          <span className={cn("whitespace-nowrap transition-opacity duration-150", collapsed ? "opacity-0" : "delay-100")}>Collapse</span>
        </Button>
      </div>
    </aside>
  );
}
