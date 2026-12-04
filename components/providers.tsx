"use client";

import { useEffect } from "react";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useLibraryBootstrap } from "@/hooks/useLibrary";

/** Marks whether the last input was a pointer, so clicks do not leave a focus ring (keyboard users still get one). */
function InputModality() {
  useEffect(() => {
    const root = document.documentElement;
    const pointer = () => root.setAttribute("data-input", "pointer");
    const keyboard = (e: KeyboardEvent) => { if (e.key === "Tab" || e.key.startsWith("Arrow")) root.setAttribute("data-input", "keyboard"); };
    root.setAttribute("data-input", "pointer");
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("keydown", keyboard, true);
    return () => { window.removeEventListener("pointerdown", pointer, true); window.removeEventListener("keydown", keyboard, true); };
  }, []);
  return null;
}

function Bootstrap() {
  // Reads persisted data after mount and keeps due dates / holds fresh
  useLibraryBootstrap();
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <TooltipProvider delayDuration={150}>
        <Bootstrap />
        <InputModality />
        {children}
        <Toaster position="bottom-right" offset={20} duration={3500} closeButton />
      </TooltipProvider>
    </ThemeProvider>
  );
}
