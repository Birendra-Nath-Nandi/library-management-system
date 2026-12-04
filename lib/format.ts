import { format } from "date-fns";
import type { Book } from "@/types/library";

export const formatDate = (iso: string) => format(new Date(iso), "d MMM yyyy");
export const formatShortDate = (iso: string) => format(new Date(iso), "d MMM");
const inrWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const inrPaise = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Amounts are rupees (INR): ₹2, ₹1,250, ₹37.50 */
export const formatMoney = (n: number) => (Number.isInteger(n) ? inrWhole.format(n) : inrPaise.format(n));

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "Due today", "Due in 3 days", "2 days overdue" */
export function dueLabel(daysLeft: number): string {
  if (daysLeft < 0) return `${plural(-daysLeft, "day")} overdue`;
  if (daysLeft === 0) return "Due today";
  if (daysLeft === 1) return "Due tomorrow";
  return `Due in ${daysLeft} days`;
}

export function shelfLabel(book: Pick<Book, "shelfLocation">): string {
  const { aisle, shelf, section } = book.shelfLocation;
  return `${section}, aisle ${aisle}, shelf ${shelf}`;
}

/** 978-0-06-112008-4 style grouping for display only */
export function prettyIsbn(isbn: string): string {
  if (isbn.length === 13) return `${isbn.slice(0, 3)}-${isbn.slice(3, 4)}-${isbn.slice(4, 6)}-${isbn.slice(6, 12)}-${isbn.slice(12)}`;
  return isbn;
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 5) return "Up late";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}
