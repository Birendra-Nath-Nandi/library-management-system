"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV, isActive } from "@/components/layout/nav-config";
import { cn } from "@/lib/utils";
import type { Role } from "@/types/library";

/** Fixed bottom tab bar for < 768px. Four core tabs per role. */
export function MobileNav({ role }: { role: Role }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Primary"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t bg-card shadow-[0_-6px_14px_-10px_hsl(var(--foreground)/0.3)] md:hidden"
    >
      <ul className={NAV[role].bottom.length >= 5 ? "grid grid-cols-5" : "grid grid-cols-4"}>
        {NAV[role].bottom.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-0 h-[3px] w-8 rounded-b-full bg-primary transition-opacity",
                    active ? "opacity-100" : "opacity-0"
                  )}
                />
                <item.icon className="h-5 w-5" aria-hidden="true" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
