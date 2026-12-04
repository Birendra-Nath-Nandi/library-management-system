"use client";

import { EmailPrompt } from "@/components/profile/email-prompt";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CommandPaletteProvider } from "@/components/layout/command-palette";
import { MobileNav } from "@/components/layout/mobile-nav";
import { NAV, canAccess } from "@/components/layout/nav-config";
import { Sidebar } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/top-bar";
import { ShellSkeleton } from "@/components/shared/skeletons";
import { useAuth } from "@/hooks/useLibrary";
import { useSidebarCollapsed } from "@/hooks/useSidebarCollapsed";
import { ROLE_HOME } from "@/lib/constants";

/**
 * Authenticated frame: desktop sidebar, sticky top bar, mobile bottom nav.
 * Also the route guard: signed-out visitors go to /login, and each role is kept in its own portal.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, role, ready, mustChangePassword } = useAuth();
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();

  const allowed = !!user && canAccess(user.role, pathname);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    } else if (mustChangePassword && pathname !== "/profile") {
      // First sign-in with a temporary password: choose a real one before anything else
      router.replace("/profile");
    } else if (!allowed) {
      router.replace(ROLE_HOME[user.role]);
    }
  }, [ready, user, allowed, mustChangePassword, pathname, router]);

  // Development only: compile the other pages in the background so switching feels as instant as a production build.
  // (The dev server builds each page on first visit. This line is removed from production builds.)
  useEffect(() => {
    if (process.env.NODE_ENV !== "development" || !role) return;
    const hrefs = NAV[role].all.map((i) => i.href).filter((h) => h !== pathname);
    let cancelled = false;
    (async () => {
      for (const h of hrefs) {
        if (cancelled) return;
        await new Promise((r) => setTimeout(r, 600));
        await fetch(h, { credentials: "same-origin" }).catch(() => undefined);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  if (!ready || !user || !role || !allowed) return <ShellSkeleton />;

  return (
    <CommandPaletteProvider>
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <Sidebar role={role} collapsed={collapsed} onToggle={toggleCollapsed} />
      <div className="flex min-h-dvh flex-col md:pl-[var(--sidebar-w)] md:transition-[padding] md:duration-200">
        <TopBar />
        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-6 md:px-8 md:pb-12 md:pt-8">
          {children}
        </main>
      </div>
      <MobileNav role={role} />
      {role === "member" && <EmailPrompt />}
    </CommandPaletteProvider>
  );
}
