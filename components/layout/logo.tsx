import Link from "next/link";
import { cn } from "@/lib/utils";

/** Three spines on a shelf: the brand mark. Colours follow the theme. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("h-9 w-9", className)} aria-hidden="true">
      <rect width="40" height="40" rx="10" className="fill-primary" />
      <rect x="9" y="11" width="6" height="19" rx="1" className="fill-primary-foreground" />
      <rect x="17" y="7" width="6" height="23" rx="1" className="fill-brass dark:fill-primary-foreground" />
      <rect
        x="25.2"
        y="12"
        width="6"
        height="18"
        rx="1"
        transform="rotate(8 28 30)"
        className="fill-primary-foreground"
      />
      <rect x="7" y="31.5" width="26" height="2" rx="1" className="fill-primary-foreground/70" />
    </svg>
  );
}

export function Logo({ collapsed = false, className, href, onNavigate }: { collapsed?: boolean; className?: string; href?: string; onNavigate?: () => void }) {
  const body = (
    <div className={cn("flex items-center gap-3", className)}>
      <LogoMark className="shrink-0" />
      {/* Always mounted and clipped by the sidebar, so it slides with the width instead of popping in */}
      <div aria-hidden={collapsed || undefined} className={cn("min-w-0 whitespace-nowrap leading-tight transition-opacity duration-150", collapsed ? "opacity-0" : "delay-100")}>
        <p className="font-display text-lg font-semibold tracking-tight">MIT Library</p>
        <p className="truncate text-[11px] text-muted-foreground" title="Mallabhum Institute of Technology">Mallabhum Institute of Technology</p>
      </div>
    </div>
  );
  if (!href) return body;
  return (
    <Link href={href} onClick={onNavigate} aria-label="MIT Library home" className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
      {body}
    </Link>
  );
}
