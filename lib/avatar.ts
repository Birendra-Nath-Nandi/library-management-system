/**
 * lib/avatar.ts
 * Default profile pictures: the same illustrated style for everyone, with hair styles chosen to match the
 * member's gender. The same name always gives the same face.
 */
import type { Gender } from "@/types/library";

const v = (n: number) => `variant${String(n).padStart(2, "0")}`;
const FEMALE_HAIR = [2, 4, 8, 10, 11, 20, 23, 28, 29, 30, 36, 37, 39, 41, 43, 45, 46, 47, 48, 57, 58, 59].map(v);
const MALE_HAIR = [1, 3, 5, 6, 7, 9, 12, 13, 15, 16, 17, 19, 21, 22, 24, 25, 26, 27, 31, 32, 33, 34, 35, 38, 40, 44, 49, 52, 53, 54, 55, 56, 60].map(v);

export function avatarFor(name: string, gender: Gender): string {
  const hair = gender === "female" ? FEMALE_HAIR : MALE_HAIR;
  const beard = gender === "female" ? 0 : 8;
  return (
    `https://api.dicebear.com/9.x/notionists/svg?seed=${encodeURIComponent(name)}` +
    `&backgroundColor=e0e7ff,fde68a,fbcfe8,bbf7d0&hair=${hair.join(",")}&beardProbability=${beard}`
  );
}
