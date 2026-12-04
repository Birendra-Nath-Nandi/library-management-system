"use client";

import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { Bookmark, BookOpenCheck, Clock, Hourglass, Info, Library, MapPin, Pencil } from "lucide-react";
import { toast } from "sonner";
import { BookCover } from "@/components/shared/book-cover";
import { Stars } from "@/components/shared/star-rating";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { useAuth, useBookDetails, useLibraryActions } from "@/hooks/useLibrary";
import { bookCourses, courseBranches, ordinal } from "@/lib/academics";
import { formatDate, plural, prettyIsbn, shelfLabel } from "@/lib/format";
import { cn, initials } from "@/lib/utils";
import { MATERIAL_LABELS, type Material } from "@/types/library";

interface BookDetailsContentProps {
  bookId: string;
  /** Dialog/Drawer title + description components so each overlay keeps correct a11y wiring */
  Title: React.ElementType;
  Description: React.ElementType;
  onClose: () => void;
  className?: string;
}

const NOT_RECORDED = <span className="font-normal text-muted-foreground">Not recorded</span>;

function fallbackSynopsis(book: { material: Material; subject: string }, courseTitles: string[]): string {
  if (book.material === "departmental") return "Kept in the departmental library for reading there. It can't be taken out of the department.";
  if (book.material === "question_paper") return "Previous years' question papers and syllabus, for use in the library.";
  const titles = [...new Set(courseTitles)];
  if (titles.length) return `Listed in the MAKAUT syllabus for ${titles.slice(0, 3).join(", ")}${titles.length > 3 ? ` and ${titles.length - 3} more` : ""}.`;
  return `A ${book.subject} title in the library's collection.`;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{children}</dd>
    </div>
  );
}

export function BookDetailsContent({ bookId, Title, Description, onClose, className }: BookDetailsContentProps) {
  const details = useBookDetails(bookId);
  const { user } = useAuth();
  const actions = useLibraryActions();

  if (!details) {
    return (
      <div className="p-6 text-center">
        <Title className="font-display text-lg font-semibold">Book not found</Title>
        <Description className="mt-1 text-sm text-muted-foreground">It may have been removed from the catalog.</Description>
        <Button className="mt-4" variant="outline" onClick={onClose}>
          Back to catalog
        </Button>
      </div>
    );
  }

  const { book, reviews, action, isWishlisted, blockedReason, holdExpiresAt } = details;
  const courses = bookCourses(book);
  const held = Math.max(0, book.availableCopies - book.freeCopies);
  const out = book.totalCopies - book.availableCopies;

  async function run<T>(pending: Promise<{ ok: true; data: T; message?: string } | { ok: false; error: string }>) {
    const result = await pending;
    if (result.ok) toast.success(result.message ?? "Done");
    else toast.error(result.error);
  }

  function renderPrimary() {
    if (!user) return null;

    if (user.role === "admin") {
      return (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild className="flex-1">
            <Link href="/admin/circulation">
              <BookOpenCheck /> Issue at circulation desk
            </Link>
          </Button>
          <Button asChild variant="outline" className="flex-1">
            <Link href={`/admin/books?edit=${book.id}`}>
              <Pencil /> Edit in inventory
            </Link>
          </Button>
        </div>
      );
    }

    switch (action?.kind) {
      case "borrow":
        return (
          <Button size="lg" className="w-full" disabled={!!blockedReason} onClick={() => run(actions.reserveForPickup(book.id))}>
            <BookOpenCheck /> Reserve for pickup
          </Button>
        );
      case "read_only":
        return (
          <Button size="lg" className="w-full" variant="outline" disabled>
            <MapPin /> Read it in the library
          </Button>
        );
      case "claim_hold":
        return (
          <Button size="lg" className="w-full" variant="outline" onClick={() => details && details.myReservationId && run(actions.cancelReservation(details.myReservationId))}>
            Cancel reservation
          </Button>
        );
      case "waitlist":
        return (
          <Button size="lg" className="w-full" variant="secondary" disabled={user.status === "suspended"} onClick={() => run(actions.joinWaitlist(book.id))}>
            <Hourglass /> Join waitlist
          </Button>
        );
      case "waitlisted":
        return (
          <Button size="lg" className="w-full" variant="outline" asChild>
            <Link href="/shelf?tab=waitlist" onClick={onClose}>
              <Hourglass /> You&apos;re #{action.position} in line. Manage
            </Link>
          </Button>
        );
      case "borrowed":
        return (
          <Button size="lg" className="w-full" variant="outline" asChild>
            <Link href="/shelf?tab=loans" onClick={onClose}>
              <BookOpenCheck /> You have this book. Go to My Shelf
            </Link>
          </Button>
        );
      default:
        return null;
    }
  }

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-2 md:px-6 md:pt-6">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-[11rem_1fr] md:gap-7">
          <div className="mx-auto w-32 md:w-full">
            <BookCover book={book} priority />
          </div>

          <div className="min-w-0">
            <Badge variant="secondary">{book.genre}</Badge>
            <Title className="mt-2 font-display text-2xl font-semibold leading-tight tracking-tight md:text-[1.7rem]">{book.title}</Title>
            <p className="mt-1 text-muted-foreground">{book.author}</p>
            <div className="mt-2 flex items-center gap-2 text-sm">
              <Stars value={book.ratingAverage} size={16} />
              <span className="font-medium">{book.reviewCount > 0 ? book.ratingAverage.toFixed(1) : "No ratings yet"}</span>
              {book.reviewCount > 0 && <span className="text-muted-foreground">({plural(book.reviewCount, "review")})</span>}
            </div>

            <div className="mt-4 rounded-lg border bg-muted/40 p-3">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Library className="h-4 w-4 text-primary" aria-hidden="true" />
                {book.freeCopies} of {book.totalCopies} {book.totalCopies === 1 ? "copy" : "copies"} available
              </p>
              <div className="mt-2 flex gap-1" aria-hidden="true">
                {Array.from({ length: book.totalCopies }).map((_, i) => (
                  <span
                    key={i}
                    className={cn(
                      "h-2 flex-1 rounded-full",
                      i < book.freeCopies ? "bg-emerald-500" : i < book.freeCopies + held ? "bg-amber-500" : "bg-muted-foreground/30"
                    )}
                  />
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {out > 0 ? `${plural(out, "copy", "copies")} on loan` : "Every copy is in the library"}
                {held > 0 ? `, ${plural(held, "copy", "copies")} set aside for reservations` : ""}
              </p>
            </div>

            <Description className="mt-4 text-[0.95rem] leading-7 text-foreground/90">{book.synopsis || fallbackSynopsis(book, courses.map((c) => c.title))}</Description>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border p-4 sm:grid-cols-3">
          <Fact label="Kind">{MATERIAL_LABELS[book.material]}</Fact>
          <Fact label="Subject">{book.subject}</Fact>
          <Fact label="ISBN">{book.isbn ? prettyIsbn(book.isbn) : NOT_RECORDED}</Fact>
          <Fact label="Publisher">{book.publisher || NOT_RECORDED}</Fact>
          <Fact label="Published">{book.publicationYear || NOT_RECORDED}</Fact>
          <Fact label="Pages">{book.pages || NOT_RECORDED}</Fact>
          <Fact label="Language">{book.language}</Fact>
          <Fact label="Find it on the shelf">
            <span className="flex items-start gap-1">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              {shelfLabel(book)}
            </span>
          </Fact>
        </dl>

        <section aria-labelledby="courses-heading" className="mt-4 rounded-lg border p-4">
          <h3 id="courses-heading" className="text-sm font-semibold">
            Where it fits in the syllabus
          </h3>
          {courses.length === 0 ? (
            <p className="mt-1.5 text-sm text-muted-foreground">Out-of-course reading. It is not prescribed for any B.Tech course.</p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-2">
              {courses.map((c) => (
                <li key={c.code}>
                  <Badge variant="outline" className="h-auto gap-1 whitespace-normal py-1 text-left font-normal">
                    <span className="font-semibold">{c.title}</span>
                    <span className="text-muted-foreground">
                      {c.code} · {courseBranches(c)}, {ordinal(c.semester)} sem
                    </span>
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Separator className="my-6" />

        <section aria-labelledby="reviews-heading">
          <h3 id="reviews-heading" className="font-display text-lg font-semibold">
            Reader reviews
          </h3>
          {reviews.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No reviews yet. Borrow it and be the first to rate it.</p>
          ) : (
            <ul className="mt-3 space-y-4">
              {reviews.map((r) => (
                <li key={r.id} className="flex gap-3">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={r.avatarUrl} alt="" />
                    <AvatarFallback>{initials(r.userName)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-sm">
                      <span className="font-medium">{r.userName}</span>
                      <Stars value={r.rating} size={12} />
                      <span className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(r.createdAt), { addSuffix: true })}</span>
                    </div>
                    {r.comment && <p className="mt-1 text-sm leading-6 text-foreground/90">{r.comment}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Action bar stays visible while the content scrolls */}
      <div className="pb-safe shrink-0 border-t bg-background px-5 pt-4 [--pb-base:1rem] md:px-6">
        {blockedReason && (
          <p role="alert" className="mb-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {blockedReason}
          </p>
        )}
        {action?.kind === "claim_hold" && holdExpiresAt && !blockedReason && (
          <p className="mb-3 flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-300">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />Set aside for you at the library desk until {formatDate(holdExpiresAt)}. Bring your digital card to collect it.
          </p>
        )}
        <div className="flex items-stretch gap-2">
          <div className="min-w-0 flex-1">{renderPrimary()}</div>
          {user?.role === "member" && (
            <Button
              size="lg"
              variant="outline"
              className="shrink-0 px-3"
              aria-pressed={isWishlisted}
              aria-label={isWishlisted ? "Remove from Want to Read" : "Save to Want to Read"}
              onClick={() => run(actions.toggleWishlist(book.id))}
            >
              <Bookmark className={cn(isWishlisted && "fill-primary text-primary")} />
              <span className="hidden sm:inline">{isWishlisted ? "Saved" : "Want to read"}</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
