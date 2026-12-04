"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ShellSkeleton } from "@/components/shared/skeletons";
import { useAuth } from "@/hooks/useLibrary";
import { ROLE_HOME } from "@/lib/constants";

/** Entry point: send each visitor to the right place. */
export default function Home() {
  const router = useRouter();
  const { user, ready } = useAuth();

  useEffect(() => {
    if (!ready) return;
    router.replace(user ? ROLE_HOME[user.role] : "/login");
  }, [ready, user, router]);

  return <ShellSkeleton />;
}
