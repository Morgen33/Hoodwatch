import { SPACE_REACTIONS, baseEmoji } from "./emoji";

/** Canonical site link used in results posts. */
export const SITE = "https://tappedin-spaces.vercel.app";
/** Posts stay under X's 280 limit. We count the raw string (URL at full length, emoji as 2), which is always >= what X counts. */
export const POST_MAX = 279;

const HANDLE = /^[A-Za-z0-9_]{1,15}$/;

export type PostInput = {
  title: string | null;
  total: number;
  emojis: { emoji: string; n: number }[];
  reactors: { username: string | null; total: number }[];
  winner: string | null;
  /** Public leaderboard link. Only pass this when the Space is shared; otherwise the post links to the site. */
  shareUrl?: string | null;
};

const nf = (n: number) => n.toLocaleString("en-US");

/** Top 3 of the ten official Space reactions (skin tones folded in, legacy 🔥 and anything else left out). */
export function topOfficialEmojis(rows: { emoji: string; n: number }[], limit = 3) {
  const official = new Set<string>(SPACE_REACTIONS);
  const sums = new Map<string, number>();
  for (const r of rows) {
    const b = baseEmoji(r.emoji);
    if (official.has(b)) sums.set(b, (sums.get(b) || 0) + r.n);
  }
  return [...sums].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([emoji, n]) => ({ emoji, n }));
}

/** A short, plain results post for a Space. Never longer than POST_MAX characters. */
export function buildPost(i: PostInput): string {
  const top = topOfficialEmojis(i.emojis);
  const names = i.reactors.map((r) => r.username).filter((u): u is string => !!u && HANDLE.test(u)).slice(0, 3);
  const winner = i.winner && HANDLE.test(i.winner) ? i.winner : null;
  const link = i.shareUrl || SITE;
  const clean = (i.title || "").replace(/\s+/g, " ").trim();

  const make = (title: string, nNames: number) => {
    const lines = [`${title || "Space recap"}: ${nf(i.total)} reaction${i.total === 1 ? "" : "s"}`];
    if (top.length) lines.push(`Top emojis: ${top.map((e) => `${e.emoji} ${nf(e.n)}`).join("  ")}`);
    if (nNames) lines.push(`Top reactors: ${names.slice(0, nNames).map((n) => "@" + n).join(" ")}`);
    if (winner) lines.push(`Giveaway winner: @${winner}`);
    lines.push(`Counted with Tapped In: ${link}`);
    return lines.join("\n");
  };

  for (let n = names.length; n >= 0; n--) {
    let text = make(clean, n);
    if (text.length <= POST_MAX) return text;
    const over = text.length - POST_MAX;
    const room = clean.length - over - 1;
    if (room >= 24) {
      text = make(clean.slice(0, room).trimEnd() + "…", n);
      if (text.length <= POST_MAX) return text;
    }
  }
  return make("Space recap", 0).slice(0, POST_MAX);
}

export const intentUrl = (text: string) => `https://x.com/intent/post?text=${encodeURIComponent(text)}`;
