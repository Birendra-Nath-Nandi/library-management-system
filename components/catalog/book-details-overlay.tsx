"use client";

import { useEffect, useState } from "react";
import { BookDetailsContent } from "@/components/catalog/book-details";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { useIsDesktop } from "@/hooks/useMediaQuery";

interface BookDetailsOverlayProps {
  /** Book to show, or null to close */
  bookId: string | null;
  onClose: () => void;
}

/** Dialog on tablet/desktop, bottom drawer on phones. */
export function BookDetailsOverlay({ bookId, onClose }: BookDetailsOverlayProps) {
  const isDesktop = useIsDesktop();
  // Keep rendering the last book while the close animation plays
  const [shownId, setShownId] = useState<string | null>(bookId);
  useEffect(() => {
    if (bookId) setShownId(bookId);
  }, [bookId]);

  const open = bookId !== null;
  const handleOpenChange = (next: boolean) => {
    if (!next) onClose();
  };

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="flex max-h-[90dvh] max-w-3xl flex-col gap-0 overflow-hidden p-0">
          {shownId && <BookDetailsContent bookId={shownId} Title={DialogTitle} Description={DialogDescription} onClose={onClose} />}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerContent className="max-h-[94dvh]">
        {shownId && <BookDetailsContent bookId={shownId} Title={DrawerTitle} Description={DrawerDescription} onClose={onClose} />}
      </DrawerContent>
    </Drawer>
  );
}
