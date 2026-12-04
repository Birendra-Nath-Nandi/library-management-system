"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/layout/logo";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useLibrary";
import { ROLE_HOME } from "@/lib/constants";

/** A drawer of catalog cards: the one memorable object on the sign-in screen. */
function CardStack() {
  return (
    <div aria-hidden="true" className="relative mx-auto h-[20rem] w-full max-w-[27rem]">
      <div className="absolute inset-0 -rotate-[5deg] rounded-md bg-[#e8dcc3] shadow-xl" />
      <div className="absolute inset-0 rotate-[2.5deg] rounded-md bg-[#f1e8d3] shadow-xl" />
      <div className="ruled absolute inset-0 overflow-hidden rounded-md bg-[#fbf7ec] px-9 pt-8 text-[#2a2438] shadow-2xl">
        <div className="absolute inset-x-0 top-[3.75rem] h-px bg-[#b5483f]/60" />
        <p className="font-display text-sm italic text-[#6b6478]">Mallabhum Institute of Technology · Library card</p>
        <p className="mt-7 font-display text-[2rem] font-semibold leading-[1.05] tracking-tight">
          Find it.
          <br />
          Reserve it.
          <br />
          Collect it.
        </p>
        <p className="mt-5 max-w-[19rem] font-display text-[0.95rem] leading-7 text-[#4a4458]">
          Browse books by department and course, reserve a copy, then pick it up at the library desk.
        </p>
        <span className="absolute bottom-3.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-[hsl(350_55%_16%)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.5)]" />
      </div>
    </div>
  );
}

export function AuthFrame({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, ready } = useAuth();

  // Already signed in: skip the form
  useEffect(() => {
    if (ready && user) router.replace(ROLE_HOME[user.role]);
  }, [ready, user, router]);

  return (
    <div className="grid grid-cols-1 min-h-dvh md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[hsl(350_55%_19%)] p-10 text-[#f6efe0] md:flex lg:p-14">
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 40 40" className="h-9 w-9" aria-hidden="true">
            <rect width="40" height="40" rx="10" fill="#f6efe0" />
            <rect x="9" y="11" width="6" height="19" rx="1" fill="hsl(350 55% 19%)" />
            <rect x="17" y="7" width="6" height="23" rx="1" fill="#c8923a" />
            <rect x="25.2" y="12" width="6" height="18" rx="1" transform="rotate(8 28 30)" fill="hsl(350 55% 19%)" />
            <rect x="7" y="31.5" width="26" height="2" rx="1" fill="hsl(350 55% 19%)" opacity="0.7" />
          </svg>
          <span className="font-display text-xl font-semibold tracking-tight">MIT Library</span>
        </div>
        <CardStack />
        <p className="text-sm text-[#f6efe0]/70">One central library for every B.Tech department. Books are collected in person at the library desk.</p>
      </aside>

      <main className="flex flex-col px-5 py-8 sm:px-10">
        <div className="mb-8 md:hidden">
          <Logo />
        </div>
        <div className="flex flex-1 items-center justify-center py-4">
          {ready && !user ? (
            children
          ) : (
            <div className="w-full max-w-sm space-y-4" aria-busy="true" aria-label="Loading">
              <Skeleton className="h-10 w-40" />
              <Skeleton className="h-4 w-64" />
              <Skeleton className="mt-6 h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
