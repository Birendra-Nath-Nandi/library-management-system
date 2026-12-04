"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Search } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { CoursePicker } from "@/components/admin/course-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLibraryActions } from "@/hooks/useLibrary";
import { lookupIsbn } from "@/lib/isbn";
import { bookFormSchema, type BookFormValues } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { GENRES, MATERIALS, MATERIAL_LABELS, SUBJECTS, type Book } from "@/types/library";

function Field({ label, htmlFor, error, hint, className, children }: { label: string; htmlFor: string; error?: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

const blank: BookFormValues = {
  isbn: "",
  title: "",
  author: "",
  genre: "Textbook",
  courseCodes: [],
  publisher: "",
  publicationYear: new Date().getFullYear(),
  synopsis: "",
  pages: 300,
  language: "English",
  material: "text",
  subject: "Miscellaneous",
  coverUrl: "",
  totalCopies: 1,
  availableCopies: 1,
  shelfLocation: { aisle: "", shelf: 1, section: "" },
};

export function BookForm({ book, onDone }: { book: Book | null; onDone: () => void }) {
  const actions = useLibraryActions();
  const [looking, setLooking] = useState(false);
  const editing = !!book;

  const {
    register,
    control,
    handleSubmit,
    getValues,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<BookFormValues>({
    resolver: zodResolver(bookFormSchema),
    defaultValues: book ? { ...book } : blank,
  });

  async function fillFromIsbn() {
    setLooking(true);
    const res = await lookupIsbn(getValues("isbn"));
    setLooking(false);
    if (!res.ok) {
      setError("isbn", { message: res.error });
      return;
    }
    const opts = { shouldValidate: true, shouldDirty: true } as const;
    const m = res.metadata;
    // Only touch fields the sources knew; everything else stays as typed
    setValue("title", m.title, opts);
    if (m.author) setValue("author", m.author, opts);
    if (m.genre) setValue("genre", m.genre, opts);
    if (m.publisher) setValue("publisher", m.publisher, opts);
    if (m.publicationYear) setValue("publicationYear", m.publicationYear, opts);
    if (m.synopsis) setValue("synopsis", m.synopsis, opts);
    if (m.pages) setValue("pages", m.pages, opts);
    if (m.language) setValue("language", m.language, opts);
    if (res.coverUrl) setValue("coverUrl", res.coverUrl, opts);
    const missing = (["author", "publisher", "publicationYear", "pages", "synopsis", "genre"] as const).filter((k) => !m[k]);
    toast.success(`Found "${m.title}" (${res.source}).${missing.length ? " Please fill in what's missing." : " Check it against the physical book."}`);
  }

  async function onSubmit(values: BookFormValues) {
    const result = await (book ? actions.updateBook(book.id, values) : actions.addBook(values));
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(result.message ?? "Saved");
    onDone();
  }

  const err = (n: string | undefined) => (n ? { "aria-invalid": true as const } : {});

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <Field label="ISBN" htmlFor="bf-isbn" error={errors.isbn?.message} hint="10 or 13 digits. Hyphens are fine.">
          <div className="flex gap-2">
            <Input id="bf-isbn" inputMode="numeric" autoComplete="off" placeholder="9780262046305" {...err(errors.isbn?.message)} {...register("isbn")} />
            <Button type="button" variant="outline" onClick={fillFromIsbn} disabled={looking} className="shrink-0">
              {looking ? <Loader2 className="animate-spin" /> : <Search />} Look up
            </Button>
          </div>
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Title" htmlFor="bf-title" error={errors.title?.message} className="sm:col-span-2">
            <Input id="bf-title" {...err(errors.title?.message)} {...register("title")} />
          </Field>
          <Field label="Author(s)" htmlFor="bf-author" error={errors.author?.message}>
            <Input id="bf-author" {...err(errors.author?.message)} {...register("author")} />
          </Field>
          <Field label="Publisher" htmlFor="bf-publisher" error={errors.publisher?.message}>
            <Input id="bf-publisher" {...err(errors.publisher?.message)} {...register("publisher")} />
          </Field>
          <Field label="Category" htmlFor="bf-genre" error={errors.genre?.message}>
            <Controller
              control={control}
              name="genre"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="bf-genre">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {GENRES.map((g) => (
                      <SelectItem key={g} value={g}>
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label="Kind of item" htmlFor="bf-material" error={errors.material?.message} hint="Decides how long it can be borrowed.">
            <Controller
              control={control}
              name="material"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="bf-material"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MATERIALS.map((m) => <SelectItem key={m} value={m}>{MATERIAL_LABELS[m]}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label="Subject" htmlFor="bf-subject" error={errors.subject?.message}>
            <Controller
              control={control}
              name="subject"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="bf-subject"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SUBJECTS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          <Field label="Language" htmlFor="bf-language" error={errors.language?.message}>
            <Input id="bf-language" {...register("language")} />
          </Field>
          <Field label="Year published" htmlFor="bf-year" error={errors.publicationYear?.message}>
            <Input id="bf-year" type="number" inputMode="numeric" {...register("publicationYear", { valueAsNumber: true })} />
          </Field>
          <Field label="Pages" htmlFor="bf-pages" error={errors.pages?.message}>
            <Input id="bf-pages" type="number" inputMode="numeric" {...register("pages", { valueAsNumber: true })} />
          </Field>
        </div>

        <div>
          <p className="mb-1.5 text-sm font-medium">Prescribed for courses</p>
          <Controller control={control} name="courseCodes" render={({ field }) => <CoursePicker idPrefix="bf-course" value={field.value} onChange={field.onChange} />} />
          {errors.courseCodes?.message && <p role="alert" className="mt-1 text-xs text-destructive">{errors.courseCodes.message}</p>}
        </div>

        <Field label="Synopsis" htmlFor="bf-synopsis" error={errors.synopsis?.message}>
          <Textarea id="bf-synopsis" rows={3} {...register("synopsis")} />
        </Field>

        <Field label="Cover image URL (optional)" htmlFor="bf-cover" error={errors.coverUrl?.message} hint="Leave empty to use a generated cover.">
          <Input id="bf-cover" inputMode="url" placeholder="https://" {...register("coverUrl")} />
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Total copies" htmlFor="bf-total" error={errors.totalCopies?.message}>
            <Input id="bf-total" type="number" inputMode="numeric" {...register("totalCopies", { valueAsNumber: true })} />
          </Field>
          <div className="text-sm text-muted-foreground sm:pt-6">
            {editing ? "Copies on loan are kept when you change the total." : "Each copy gets its own barcode number."}
          </div>
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Shelf location</legend>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Aisle" htmlFor="bf-aisle" error={errors.shelfLocation?.aisle?.message}>
              <Input id="bf-aisle" placeholder="T-CS" {...register("shelfLocation.aisle")} />
            </Field>
            <Field label="Shelf" htmlFor="bf-shelf" error={errors.shelfLocation?.shelf?.message}>
              <Input id="bf-shelf" type="number" inputMode="numeric" {...register("shelfLocation.shelf", { valueAsNumber: true })} />
            </Field>
            <Field label="Section" htmlFor="bf-section" error={errors.shelfLocation?.section?.message}>
              <Input id="bf-section" placeholder="Computer Science" {...register("shelfLocation.section")} />
            </Field>
          </div>
        </fieldset>
      </div>

      <div className="pb-safe flex shrink-0 justify-end gap-2 border-t bg-background px-5 pt-3 [--pb-base:0.75rem]">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" />}
          {editing ? "Save changes" : "Add book"}
        </Button>
      </div>
    </form>
  );
}
