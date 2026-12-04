/** Collision-safe id generator: works in browsers, Node and during SSR. */
export function createId(prefix: string): string {
  const random =
    typeof globalThis.crypto !== "undefined" && "randomUUID" in globalThis.crypto
      ? globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14).padEnd(12, "0");
  return `${prefix}_${random}`;
}
