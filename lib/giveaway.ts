import { baseEmoji, countTowardBase, SPACE_REACTIONS, giveawayEmojiChoices } from "./emoji";

export { SPACE_REACTIONS, giveawayEmojiChoices, baseEmoji, countTowardBase };

export type GiveMode = "all" | "top";

export type Entrant = { handle: string; label?: string; score?: number };

export function parseHandles(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of String(text || "").split(/[,;\s]+/)) {
    const h = raw.replace(/^@/, "").trim().toLowerCase();
    if (!/^[a-z0-9_]{1,15}$/.test(h) || seen.has(h)) continue;
    seen.add(h);
    out.push(h);
  }
  return out;
}

export function exclusionSet(opts: {
  selfHandle?: string | null;
  cohosts?: string[] | null;
  extra?: string;
  excludeMe?: boolean;
  excludeCohosts?: boolean;
}): Set<string> {
  const set = new Set<string>();
  if (opts.excludeMe && opts.selfHandle) set.add(opts.selfHandle.replace(/^@/, "").toLowerCase());
  if (opts.excludeCohosts) {
    for (const h of opts.cohosts || []) set.add(h.replace(/^@/, "").toLowerCase());
  }
  for (const h of parseHandles(opts.extra || "")) set.add(h);
  return set;
}

/** Everyone we can actually name: reactors plus host, co-hosts and speakers. Silent listeners are not available from X. */
export function everyoneEntrants(
  people: { handle: string; label?: string }[],
  excluded: Set<string>,
): Entrant[] {
  const seen = new Set<string>();
  const out: Entrant[] = [];
  for (const p of people) {
    const handle = (p.handle || "").replace(/^@/, "").toLowerCase();
    if (!handle || excluded.has(handle) || seen.has(handle)) continue;
    seen.add(handle);
    out.push({ handle, label: p.label });
  }
  return out;
}

/**
 * People who sent the chosen emoji the most (skin tones and ❤/❤️ already folded via baseEmoji).
 * The pool is the tie group at the top; a later fair draw picks among them.
 */
export function topEmojiEntrants(
  people: { handle: string; label?: string; emojis: Record<string, number> }[],
  emoji: string,
  excluded: Set<string>,
): { pool: Entrant[]; max: number } {
  const base = baseEmoji(emoji);
  const scored: Entrant[] = [];
  for (const p of people) {
    const handle = (p.handle || "").replace(/^@/, "").toLowerCase();
    if (!handle || excluded.has(handle)) continue;
    const score = countTowardBase(p.emojis, base);
    if (score > 0) scored.push({ handle, label: p.label, score });
  }
  const max = scored.reduce((m, p) => Math.max(m, p.score || 0), 0);
  return { pool: scored.filter((p) => (p.score || 0) === max && max > 0), max };
}

/** Same verify rule as the dashboard README: index = int(first 12 hex of sha256(seed + ":" + sortedEntrants)) % n. */
export async function drawFair(handles: string[]): Promise<{ winner: string; seed: string; index: number; entrants: string[] }> {
  const entrants = [...new Set(handles.map((h) => h.replace(/^@/, "").toLowerCase()).filter(Boolean))].sort();
  if (!entrants.length) throw new Error("no eligible");
  const buf = new Uint8Array(16);
  crypto.getRandomValues(buf);
  const seed = [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(seed + ":" + entrants.join(",")));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const index = parseInt(hex.slice(0, 12), 16) % entrants.length;
  return { winner: entrants[index], seed, index, entrants };
}
