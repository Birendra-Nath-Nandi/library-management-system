/** Code 39 barcodes (letters, digits and "-"): simple, and every handheld scanner reads them. */
const PATTERNS: Record<string, string> = {
  "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn", "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw", "8": "wnnwnnwnn", "9": "nnwwnnwnn",
  A: "wnnnnwnnw", B: "nnwnnwnnw", C: "wnwnnwnnn", D: "nnnnwwnnw", E: "wnnnwwnnn", F: "nnwnwwnnn", G: "nnnnnwwnw", H: "wnnnnwwnn", I: "nnwnnwwnn", J: "nnnnwwwnn",
  K: "wnnnnnnww", L: "nnwnnnnww", M: "wnwnnnnwn", N: "nnnnwnnww", O: "wnnnwnnwn", P: "nnwnwnnwn", Q: "nnnnnnwww", R: "wnnnnnwwn", S: "nnwnnnwwn", T: "nnnnwnwwn",
  U: "wwnnnnnnw", V: "nwwnnnnnw", W: "wwwnnnnnn", X: "nwnnwnnnw", Y: "wwnnwnnnn", Z: "nwwnwnnnn", "-": "nwnnnnwnw", ".": "wwnnnnwnn", " ": "nwwnnnwnn", "*": "nwnnwnwnn",
};

export interface BarcodeBars { width: number; bars: { x: number; w: number }[] }

/** Bar positions for `text`, in units where a narrow bar is 1. */
export function code39(text: string): BarcodeBars {
  const chars = `*${text.toUpperCase()}*`.split("");
  const bars: { x: number; w: number }[] = [];
  let x = 0;
  for (let ci = 0; ci < chars.length; ci++) {
    const p = PATTERNS[chars[ci]];
    if (!p) throw new Error(`Cannot print "${chars[ci]}" in a barcode`);
    for (let i = 0; i < 9; i++) {
      const w = p[i] === "w" ? 3 : 1;
      if (i % 2 === 0) bars.push({ x, w });
      x += w;
    }
    x += 1; // gap between characters
  }
  return { width: x - 1, bars };
}
