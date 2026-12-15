/**
 * Fully-qualify emoji the same way Tapped In 1.8.2 does in the extension.
 * Bare U+2764 ❤ is text-default and renders as a white/outlined heart unless
 * U+FE0F is present. We add FE0F for text-default emoji, never before a skin
 * tone, and keep ZWJ sequences, flags, and skin tones as distinct graphemes.
 */
const FE0F = 0xFE0F, FE0E = 0xFE0E, ZWJ = 0x200D, KEYCAP = 0x20E3;
const SKIN = new Set([0x1F3FB, 0x1F3FC, 0x1F3FD, 0x1F3FE, 0x1F3FF]);

// Emoji=Yes but Emoji_Presentation=No (Unicode 18.0 emoji-data.txt).
const TEXT_DEFAULT_RANGES: ReadonlyArray<readonly [number, number]> = [
    [0x23, 0x23],
    [0x2a, 0x2a],
    [0x30, 0x39],
    [0xa9, 0xa9],
    [0xae, 0xae],
    [0x203c, 0x203c],
    [0x2049, 0x2049],
    [0x2122, 0x2122],
    [0x2139, 0x2139],
    [0x2194, 0x2199],
    [0x21a9, 0x21aa],
    [0x2328, 0x2328],
    [0x23cf, 0x23cf],
    [0x23ed, 0x23ef],
    [0x23f1, 0x23f2],
    [0x23f8, 0x23fa],
    [0x24c2, 0x24c2],
    [0x25aa, 0x25ab],
    [0x25b6, 0x25b6],
    [0x25c0, 0x25c0],
    [0x25fb, 0x25fc],
    [0x2600, 0x2604],
    [0x260e, 0x260e],
    [0x2611, 0x2611],
    [0x2618, 0x2618],
    [0x261d, 0x261d],
    [0x2620, 0x2620],
    [0x2622, 0x2623],
    [0x2626, 0x2626],
    [0x262a, 0x262a],
    [0x262e, 0x262f],
    [0x2638, 0x263a],
    [0x2640, 0x2640],
    [0x2642, 0x2642],
    [0x265f, 0x2660],
    [0x2663, 0x2663],
    [0x2665, 0x2666],
    [0x2668, 0x2668],
    [0x267b, 0x267b],
    [0x267e, 0x267e],
    [0x2692, 0x2692],
    [0x2694, 0x2697],
    [0x2699, 0x2699],
    [0x269b, 0x269c],
    [0x26a0, 0x26a0],
    [0x26a7, 0x26a7],
    [0x26b0, 0x26b1],
    [0x26c8, 0x26c8],
    [0x26cf, 0x26cf],
    [0x26d1, 0x26d1],
    [0x26d3, 0x26d3],
    [0x26e9, 0x26e9],
    [0x26f0, 0x26f1],
    [0x26f4, 0x26f4],
    [0x26f7, 0x26f9],
    [0x2702, 0x2702],
    [0x2708, 0x2709],
    [0x270c, 0x270d],
    [0x270f, 0x270f],
    [0x2712, 0x2712],
    [0x2714, 0x2714],
    [0x2716, 0x2716],
    [0x271d, 0x271d],
    [0x2721, 0x2721],
    [0x2733, 0x2734],
    [0x2744, 0x2744],
    [0x2747, 0x2747],
    [0x2763, 0x2764],
    [0x27a1, 0x27a1],
    [0x2934, 0x2935],
    [0x2b05, 0x2b07],
    [0x3030, 0x3030],
    [0x303d, 0x303d],
    [0x3297, 0x3297],
    [0x3299, 0x3299],
    [0x1f170, 0x1f171],
    [0x1f17e, 0x1f17f],
    [0x1f202, 0x1f202],
    [0x1f237, 0x1f237],
    [0x1f321, 0x1f321],
    [0x1f324, 0x1f32c],
    [0x1f336, 0x1f336],
    [0x1f37d, 0x1f37d],
    [0x1f396, 0x1f397],
    [0x1f399, 0x1f39b],
    [0x1f39e, 0x1f39f],
    [0x1f3cb, 0x1f3ce],
    [0x1f3d4, 0x1f3df],
    [0x1f3f3, 0x1f3f3],
    [0x1f3f5, 0x1f3f5],
    [0x1f3f7, 0x1f3f7],
    [0x1f43f, 0x1f43f],
    [0x1f441, 0x1f441],
    [0x1f4fd, 0x1f4fd],
    [0x1f549, 0x1f54a],
    [0x1f56f, 0x1f570],
    [0x1f573, 0x1f579],
    [0x1f587, 0x1f587],
    [0x1f58a, 0x1f58d],
    [0x1f590, 0x1f590],
    [0x1f5a5, 0x1f5a5],
    [0x1f5a8, 0x1f5a8],
    [0x1f5b1, 0x1f5b2],
    [0x1f5bc, 0x1f5bc],
    [0x1f5c2, 0x1f5c4],
    [0x1f5d1, 0x1f5d3],
    [0x1f5dc, 0x1f5de],
    [0x1f5e1, 0x1f5e1],
    [0x1f5e3, 0x1f5e3],
    [0x1f5e8, 0x1f5e8],
    [0x1f5ef, 0x1f5ef],
    [0x1f5f3, 0x1f5f3],
    [0x1f5fa, 0x1f5fa],
    [0x1f6cb, 0x1f6cb],
    [0x1f6cd, 0x1f6cf],
    [0x1f6e0, 0x1f6e5],
    [0x1f6e9, 0x1f6e9],
    [0x1f6f0, 0x1f6f0],
    [0x1f6f3, 0x1f6f3]
];

const SKIP_BARE_FE0F = new Set([0x23, 0x2A, 0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0xA9, 0xAE, 0x2122]);

function isTextDefault(cp: number): boolean {
  let lo = 0, hi = TEXT_DEFAULT_RANGES.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = TEXT_DEFAULT_RANGES[mid];
    if (cp < r[0]) hi = mid - 1;
    else if (cp > r[1]) lo = mid + 1;
    else return true;
  }
  return false;
}

const cpsOf = (s: string) => [...s].map((ch) => ch.codePointAt(0)!);

function graphemes(s: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    try {
      return [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(s)].map((x) => x.segment);
    } catch {
      /* fall through */
    }
  }
  return s ? [...s] : [];
}

function qualify(s: string): string {
  const cps = cpsOf(s);
  const out: number[] = [];
  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i];
    if (cp === FE0E || cp === FE0F) continue;
    out.push(cp);
    let j = i + 1;
    while (j < cps.length && (cps[j] === FE0F || cps[j] === FE0E)) j++;
    const next = j < cps.length ? cps[j] : 0;
    const wants = isTextDefault(cp) && !SKIN.has(next);
    const skipBare = SKIP_BARE_FE0F.has(cp) && next !== KEYCAP;
    if (wants && !skipBare) out.push(FE0F);
  }
  return String.fromCodePoint(...out);
}

const EMOJI_RE =
  /(?:\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})(?:\uFE0F|\p{Emoji_Modifier})?)*)/gu;

function hasEmoji(t: string): boolean {
  EMOJI_RE.lastIndex = 0;
  return EMOJI_RE.test(t);
}

function isLikelyEmoji(s: string): boolean {
  if (!s) return false;
  const onlyMarks = [...s].every((ch) => {
    const c = ch.codePointAt(0)!;
    return c === FE0F || c === FE0E || c === ZWJ || c === KEYCAP || SKIN.has(c);
  });
  if (onlyMarks) return false;
  return hasEmoji(s);
}

/** Fully-qualified form, or null if this is not an emoji grapheme. */
export function normalizeEmoji(input: string | null | undefined): string | null {
  if (input == null) return null;
  const t = String(input).trim().replace(/\s+/g, "").replace(/\u2665\uFE0E?/g, "\u2764\uFE0F"); // ♥ -> ❤️
  if (!t) return null;
  const segs = graphemes(t).map(qualify);
  const good = segs.filter(isLikelyEmoji);
  if (!good.length || good.length !== segs.length || segs.length > 3) return null;
  if (good.length === 1 && /^[\u00A9\u00AE\u2122]$/.test(good[0])) return null;
  return good[0];
}

/** Like normalizeEmoji, but never drops a stored key: falls back to the original string. */
export function canonicalEmoji(input: string): string {
  return normalizeEmoji(input) || input;
}

export function mergeEmojiCounts(counts: Record<string, number>): Record<string, number> {
  const next: Record<string, number> = {};
  for (const [k, n] of Object.entries(counts)) {
    const c = canonicalEmoji(k);
    next[c] = (next[c] || 0) + n;
  }
  return next;
}

export function mergeEmojiTallies<T extends { emoji: string; n: number }>(rows: T[]): T[] {
  const map = new Map<string, T>();
  for (const row of rows) {
    const e = canonicalEmoji(row.emoji);
    const prev = map.get(e);
    if (prev) {
      prev.n += row.n;
      if ("people" in prev && "people" in row) {
        const p = prev as T & { people?: number };
        const r = row as T & { people?: number };
        p.people = (p.people || 0) + (r.people || 0);
      }
    } else {
      map.set(e, { ...row, emoji: e });
    }
  }
  return [...map.values()].sort((a, b) => b.n - a.n);
}

export function mergeLeaderboard<T extends { emojis: Record<string, number> }>(rows: T[]): T[] {
  return rows.map((r) => ({ ...r, emojis: mergeEmojiCounts(r.emojis) }));
}

export function uniqueEmojis(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of list) {
    const c = canonicalEmoji(e);
    if (!c || seen.has(c)) continue;
    seen.add(c);
    out.push(c);
  }
  return out;
}


/** X Spaces reactions: the May 2024+ ten, plus the heart colours X's new Spaces UI (Dec 2026) offers. Still no 🔥. */
export const SPACE_REACTIONS = ["😂", "😲", "😢", "💜", "💯", "👏", "✊", "👍", "👎", "👋", "❤️", "🧡", "💛", "💚", "💙", "🤎", "🖤", "🩷"] as const;

/**
 * Fold skin-tone modifiers into the base emoji for giveaway scoring.
 * 👏🏽 and 👏 both become 👏; 👩🏽‍💻 becomes 👩‍💻. ZWJ combos and flags stay intact.
 * Hearts are already merged by canonicalEmoji (❤ = ❤️).
 */
export function baseEmoji(input: string): string {
  const canon = canonicalEmoji(input);
  if (!canon) return input;
  const stripped = String.fromCodePoint(
    ...[...canon].map((ch) => ch.codePointAt(0)!).filter((cp) => !SKIN.has(cp)),
  );
  return canonicalEmoji(stripped) || stripped;
}

/** How many of this person's reactions count as the given base emoji. */
export function countTowardBase(emojis: Record<string, number> | undefined, base: string): number {
  const b = baseEmoji(base);
  let n = 0;
  for (const [k, c] of Object.entries(emojis || {})) if (baseEmoji(k) === b) n += c;
  return n;
}

/** Unique base forms, official ten first, then any extras seen in the data (e.g. legacy 🔥). */
export function giveawayEmojiChoices(seen: string[]): string[] {
  const extra = new Set<string>();
  for (const e of seen) {
    const b = baseEmoji(e);
    if (b && !(SPACE_REACTIONS as readonly string[]).includes(b)) extra.add(b);
  }
  return [...SPACE_REACTIONS, ...[...extra].sort()];
}
