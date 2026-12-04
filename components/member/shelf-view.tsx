"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bookmark, BookMarked, Hourglass, Library } from "lucide-react";
import { toast } from "sonner";
import { BookCard } from "@/components/catalog/book-card";
import { BookDetailsOverlay } from "@/components/catalog/book-details-overlay";
import { HistoryList } from "@/components/member/history-list";
import { LoanCard } from "@/components/member/loan-card";
import { WaitlistCard } from "@/components/member/waitlist-card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBooksWithMeta, useLibraryActions, useMemberPortal } from "@/hooks/useLibrary";

const TABS = ["loans", "waitlist", "history", "wishlist"] as const;
type TabId = (typeof TABS)[number];

export function ShelfView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const actions = useLibraryActions();
  const portal = useMemberPortal();
  const books = useBooksWithMeta();

  const tabParam = params.get("tab");
  const tab: TabId = (TABS as readonly string[]).includes(tabParam ?? "") ? (tabParam as TabId) : "loans";
  const selectedBookId = params.get("book");

  const setTab = useCallback(
    (next: string) => router.replace(`${pathname}?tab=${next}`, { scroll: false }),
    [router, pathname]
  );
  const openBook = useCallback((id: string) => router.replace(`${pathname}?tab=${tab}&book=${id}`, { scroll: false }), [router, pathname, tab]);
  const closeBook = useCallback(() => router.replace(`${pathname}?tab=${tab}`, { scroll: false }), [router, pathname, tab]);
  const goCatalog = () => router.push("/catalog");

  const wanted = useMemo(
    () =>
      portal.wanted
        .map((w) => books.find((b) => b.id === w.book.id))
        .filter((b): b is NonNullable<typeof b> => !!b),
    [portal.wanted, books]
  );

  const counts = {
    loans: portal.activeLoans.length,
    waitlist: portal.queue.length,
    history: portal.history.length,
    wishlist: portal.wanted.length,
  };

  return (
    <>
      <PageHeader title="My Shelf" description="Books you have, books set aside for you at the library desk, and what you want to read next." />

      <Tabs value={tab} onValueChange={setTab}>
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList className="h-11 w-full justify-between sm:w-auto sm:justify-center [&>button]:px-2 sm:[&>button]:px-3">
            <TabsTrigger value="loans"><span className="sm:hidden">Loans</span><span className="hidden sm:inline">Active loans</span> ({counts.loans})</TabsTrigger>
            <TabsTrigger value="waitlist"><span className="sm:hidden">Reserved</span><span className="hidden sm:inline">Reservations</span> ({counts.waitlist})</TabsTrigger>
            <TabsTrigger value="history">History ({counts.history})</TabsTrigger>
            <TabsTrigger value="wishlist"><span className="sm:hidden">Wishlist</span><span className="hidden sm:inline">Want to read</span> ({counts.wishlist})</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="loans">
          {portal.activeLoans.length === 0 ? (
            <EmptyState
              icon={BookMarked}
              title="No books on loan"
              description="Books the librarian hands you at the desk show up here with their due dates."
              action={{ label: "Browse the catalog", onClick: goCatalog }}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {portal.activeLoans.map((v) => (
                <LoanCard key={v.loan.id} view={v} onOpenBook={openBook} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="waitlist">
          {portal.queue.length === 0 ? (
            <EmptyState
              icon={Hourglass}
              title="No reservations"
              description="Reserve a book and we set a copy aside at the library desk. If every copy is out, join the waitlist instead."
              action={{ label: "Find a book", onClick: goCatalog }}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {portal.queue.map((v) => (
                <WaitlistCard key={v.reservation.id} view={v} onOpenBook={openBook} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="history">
          <HistoryList items={portal.history} onOpenBook={openBook} onBrowse={goCatalog} />
        </TabsContent>

        <TabsContent value="wishlist">
          {wanted.length === 0 ? (
            <EmptyState
              icon={Bookmark}
              title="Your Want to Read list is empty"
              description="Tap the bookmark on any book to save it here for later."
              action={{ label: "Browse the catalog", onClick: goCatalog }}
            />
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
              {wanted.map((b) => (
                <li key={b.id} className="flex flex-col gap-2">
                  <BookCard book={b} saved onOpen={openBook} />
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground"
                    onClick={async () => {
                      const r = await actions.toggleWishlist(b.id);
                      if (r.ok) toast.success(r.message ?? "Removed");
                    }}
                  >
                    <Library /> Remove from list
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>

      <BookDetailsOverlay bookId={selectedBookId} onClose={closeBook} />
    </>
  );
}
