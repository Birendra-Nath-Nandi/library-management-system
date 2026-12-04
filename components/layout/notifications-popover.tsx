"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { AlertTriangle, Bell, BellOff, BookCheck, CircleDollarSign, Clock, Info, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useAuth, useNotifications } from "@/hooks/useLibrary";
import { cn } from "@/lib/utils";
import type { AppNotification, NotificationType } from "@/types/library";

const ICONS: Record<NotificationType, { icon: LucideIcon; tone: string }> = {
  due_soon: { icon: Clock, tone: "text-amber-600 dark:text-amber-400" },
  overdue: { icon: AlertTriangle, tone: "text-destructive" },
  hold_ready: { icon: BookCheck, tone: "text-emerald-600 dark:text-emerald-400" },
  fine: { icon: CircleDollarSign, tone: "text-destructive" },
  info: { icon: Info, tone: "text-muted-foreground" },
};

export function NotificationsPopover() {
  const router = useRouter();
  const { role } = useAuth();
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);

  function handleOpen(n: AppNotification) {
    markRead(n.id);
    setOpen(false);
    if (role !== "member") return;
    const tab = n.type === "hold_ready" ? "waitlist" : n.type === "fine" ? "history" : n.type === "info" ? null : "loans";
    if (tab) router.push(`/shelf?tab=${tab}`);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        >
          <Bell className="h-[1.15rem] w-[1.15rem]" />
          {unreadCount > 0 && (
            <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-primary-foreground">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="font-sans text-sm font-semibold">Notifications</h2>
          <Button variant="ghost" size="sm" disabled={unreadCount === 0} onClick={markAllRead}>
            Mark all read
          </Button>
        </div>
        {notifications.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <BellOff className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium">You&apos;re all caught up</p>
            <p className="text-xs text-muted-foreground">Due dates, holds and fines will show up here.</p>
          </div>
        ) : (
          <ScrollArea className="max-h-[22rem]">
            <ul className="divide-y">
              {notifications.slice(0, 20).map((n) => {
                const { icon: Icon, tone } = ICONS[n.type];
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => handleOpen(n)}
                      className={cn(
                        "flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none",
                        !n.read && "bg-primary/[0.04]"
                      )}
                    >
                      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", tone)} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">{n.title}</span>
                          {!n.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{n.message}</span>
                        <span className="mt-1 block text-[11px] text-muted-foreground/80">
                          {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </ScrollArea>
        )}
      </PopoverContent>
    </Popover>
  );
}
