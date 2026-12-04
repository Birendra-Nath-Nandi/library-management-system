"use client";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { useIsDesktop } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";

interface ResponsiveOverlayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Tailwind max-width class for the desktop dialog */
  widthClass?: string;
  children: React.ReactNode;
}

/** Dialog on tablet/desktop, bottom drawer on phones. Children manage their own scrolling + footer. */
export function ResponsiveOverlay({ open, onOpenChange, title, description, widthClass = "max-w-2xl", children }: ResponsiveOverlayProps) {
  const isDesktop = useIsDesktop();
  const header = (
    <div className="shrink-0 border-b px-5 py-4 text-left">
      {isDesktop ? (
        <DialogTitle className="font-display text-xl font-semibold">{title}</DialogTitle>
      ) : (
        <DrawerTitle className="font-display text-xl font-semibold">{title}</DrawerTitle>
      )}
      {isDesktop ? (
        <DialogDescription className={cn("mt-1 text-sm", !description && "sr-only")}>{description ?? title}</DialogDescription>
      ) : (
        <DrawerDescription className={cn("mt-1 text-sm", !description && "sr-only")}>{description ?? title}</DrawerDescription>
      )}
    </div>
  );

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className={cn("flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0", widthClass)}>
          {header}
          {children}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[94dvh]">
        {header}
        {children}
      </DrawerContent>
    </Drawer>
  );
}
