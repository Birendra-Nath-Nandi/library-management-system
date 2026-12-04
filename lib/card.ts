import type { User } from "@/types/library";

/** Card codes are printed as QR and Code 128 barcodes; scanners may add whitespace or change the case. */
export function normalizeCardCode(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toUpperCase();
}

/** Finds the member (never the librarian account) whose library card carries this code. */
export function findMemberByCard(users: User[], raw: string): User | null {
  const code = normalizeCardCode(raw);
  if (!code) return null;
  return users.find((u) => u.role === "member" && u.memberCode.toUpperCase() === code) ?? null;
}
