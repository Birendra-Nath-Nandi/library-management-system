/**
 * lib/schemas.ts
 * Zod schemas shared by React Hook Form (client) and the store (defence in depth).
 */
import { z } from "zod";
import { GENRES, MATERIALS, SUBJECTS, type Material } from "@/types/library";

const MATERIAL_ENUM = MATERIALS as unknown as [Material, ...Material[]];
import { COURSES } from "@/lib/academics";


export const ISBN_REGEX = /^(?:\d{9}[\dX]|97[89]\d{10})$/;

export function normalizeIsbn(raw: string): string {
  return raw.replace(/[\s-]/g, "").toUpperCase();
}

export const loginSchema = z.object({
  email: z.string().trim().min(1, "Enter your roll number or email").max(200),
  password: z.string().min(1, "Password is required"),
});
export type LoginValues = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    next: z.string().min(6, "At least 6 characters").max(64),
    confirm: z.string().min(1, "Please confirm the new password"),
  })
  .refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Passwords do not match" });
export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

export const bookObject = z.object({
    /** Optional: books catalogued from the syllabus lists start without one */
    isbn: z
      .string()
      .transform(normalizeIsbn)
      .refine((v) => v === "" || ISBN_REGEX.test(v), "Enter a valid ISBN-10 or ISBN-13, or leave it empty"),
    title: z.string().trim().min(1, "Title is required").max(160),
    author: z.string().trim().min(1, "Author is required").max(120),
    genre: z.enum(GENRES, { errorMap: () => ({ message: "Select a genre" }) }),
    courseCodes: z
      .array(z.string())
      .refine((codes) => codes.every((c) => COURSES.some((x) => x.code === c)), "Unknown course selected"),
    publisher: z.string().trim().max(120),
    /** 0 means "not recorded" */
    publicationYear: z
      .number({ invalid_type_error: "Enter a year, or 0 if unknown" })
      .int()
      .refine((v) => v === 0 || v >= 1450, "Year must be 1450 or later")
      .refine((v) => v <= new Date().getFullYear() + 1, "Year can't be in the future"),
    synopsis: z.string().trim().max(1200),
    /** 0 means "not recorded" */
    pages: z.number({ invalid_type_error: "Enter page count, or 0 if unknown" }).int().min(0).max(5000),
    language: z.string().trim().min(2).max(40),
    material: z.enum(MATERIAL_ENUM),
    subject: z.enum(SUBJECTS),
    coverUrl: z
      .string()
      .trim()
      .refine((v) => v === "" || /^https?:\/\//i.test(v), "Cover must be an http(s) URL or left empty"),
    totalCopies: z.number({ invalid_type_error: "Enter total copies" }).int().min(1, "At least 1 copy").max(500),
    availableCopies: z.number({ invalid_type_error: "Enter available copies" }).int().min(0).max(500),
    shelfLocation: z.object({
      aisle: z.string().trim().min(1, "Aisle is required").max(10),
      shelf: z.number({ invalid_type_error: "Enter shelf" }).int().min(1).max(99),
      section: z.string().trim().min(1, "Section is required").max(40),
    }),
});

export const bookFormSchema = bookObject;
export type BookFormValues = z.infer<typeof bookFormSchema>;

export const policySchema = z.object({
  group: z.enum(["student", "staff"]),
  material: z.enum(MATERIAL_ENUM),
  max: z.number().int().min(0).max(50),
  days: z.number().int().min(0, "Days can't be negative").max(400),
  renewable: z.boolean(),
});

export const settingsSchema = z.object({
  policies: z.array(policySchema).min(1),
  maxRenewals: z.number().int().min(0).max(10),
  dailyLateFee: z.number().min(0, "Can't be negative").max(100, "Keep it at ₹100 a day or less"),
  fineBlockThreshold: z.number().min(0).max(10000),
  holdWindowDays: z.number().int().min(1).max(14),
  closedWeekdays: z.array(z.number().int().min(0).max(6)).max(7),
  openHour: z.number().int().min(0).max(23),
  closeHour: z.number().int().min(1).max(24),
  holidays: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), name: z.string().max(80) })).max(200),
});
export type SettingsValues = z.infer<typeof settingsSchema>;

export const reviewSchema = z.object({
  rating: z.number().int().min(1, "Pick a star rating").max(5),
  comment: z.string().trim().max(600, "Keep it under 600 characters"),
});
export type ReviewValues = z.infer<typeof reviewSchema>;

export const fineAdjustSchema = z.object({
  amount: z.number({ invalid_type_error: "Enter an amount" }).min(0, "Amount can't be negative").max(100000),
});

export const manualFineSchema = z.object({
  amount: z.number({ invalid_type_error: "Enter an amount" }).positive("Amount must be greater than ₹0").max(100000),
  reason: z.string().trim().min(3, "Add a reason").max(120),
});
