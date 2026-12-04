"use client";

import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { StarInput } from "@/components/shared/star-rating";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useLibraryActions } from "@/hooks/useLibrary";
import { reviewSchema, type ReviewValues } from "@/lib/schemas";
import type { Book, Review } from "@/types/library";

interface ReviewDialogProps {
  book: Book | null;
  existing: Review | null;
  onOpenChange: (open: boolean) => void;
}

export function ReviewDialog({ book, existing, onOpenChange }: ReviewDialogProps) {
  const actions = useLibraryActions();
  const {
    control,
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<ReviewValues>({
    resolver: zodResolver(reviewSchema),
    defaultValues: { rating: 0, comment: "" },
  });

  useEffect(() => {
    if (book) reset({ rating: existing?.rating ?? 0, comment: existing?.comment ?? "" });
  }, [book, existing, reset]);

  const commentLength = watch("comment")?.length ?? 0;

  async function onSubmit(values: ReviewValues) {
    if (!book) return;
    const r = await actions.submitReview({ bookId: book.id, rating: values.rating, comment: values.comment });
    if (r.ok) {
      toast.success(r.message ?? "Review saved");
      onOpenChange(false);
    } else {
      toast.error(r.error);
    }
  }

  return (
    <Dialog open={!!book} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{existing ? "Edit your review" : "Rate this book"}</DialogTitle>
          <DialogDescription>{book?.title}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div>
            <Controller control={control} name="rating" render={({ field }) => <StarInput value={field.value} onChange={field.onChange} />} />
            {errors.rating && (
              <p role="alert" className="mt-1 text-sm text-destructive">
                {errors.rating.message}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-comment">Your thoughts (optional)</Label>
            <Textarea id="review-comment" rows={4} maxLength={600} aria-invalid={!!errors.comment} placeholder="What did you like or not like about it?" {...register("comment")} />
            <p className="text-right text-xs text-muted-foreground">{commentLength} / 600</p>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{existing ? "Save changes" : "Submit review"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
