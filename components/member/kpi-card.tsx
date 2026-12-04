import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Tone = "default" | "good" | "warn" | "bad";

const TONES: Record<Tone, string> = {
  default: "bg-muted text-foreground",
  good: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  warn: "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300",
  bad: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
};

interface KpiCardProps {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: Tone;
  children?: React.ReactNode;
  className?: string;
}

export function KpiCard({ icon: Icon, label, value, hint, tone = "default", children, className }: KpiCardProps) {
  return (
    <Card className={cn("flex flex-col p-3.5 sm:p-4 md:p-5", className)}>
      <div className="flex items-start gap-2 sm:items-center sm:gap-2.5">
        <span className={cn("flex h-7 w-7 shrink-0 items-center sm:h-8 sm:w-8 justify-center rounded-md", TONES[tone])}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <p className="text-xs font-medium leading-tight text-muted-foreground sm:text-sm">{label}</p>
      </div>
      <p className="mt-3 font-display text-2xl font-semibold leading-none sm:text-3xl tracking-tight tabular-nums">{value}</p>
      {hint && <p className="mt-1.5 text-xs text-muted-foreground sm:mt-2 sm:text-sm">{hint}</p>}
      {children && <div className="mt-3">{children}</div>}
    </Card>
  );
}
