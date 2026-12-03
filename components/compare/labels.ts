import type { SpaceLite } from "@/lib/stats";

/** A, B, C… in the order the Spaces are shown, so every section on the page uses the same short names. */
export const letter = (i: number) => String.fromCharCode(65 + (i % 26));

// Titles are often stuffed with emojis and trailing decoration. Keep the words, drop the noise.
const NOISE = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]/gu;

export function cleanTitle(s: Pick<SpaceLite, "title" | "space_id">, max = 36): string {
  const t = (s.title ?? "").replace(NOISE, "").replace(/[\s|·•—–-]+$/g, "").replace(/\s+/g, " ").trim();
  const base = t || `Space ${s.space_id.slice(-4)}`;
  return base.length > max ? base.slice(0, max - 1).trimEnd() + "…" : base;
}

/** Full title for hover text. */
export const fullTitle = (s: Pick<SpaceLite, "title" | "space_id">) => (s.title ?? "").trim() || `Space ${s.space_id}`;
