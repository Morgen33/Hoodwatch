import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = SupabaseClient<any, any, any>;
import { baseEmoji, canonicalEmoji } from "./emoji";

/** One reaction, with the emoji normalized (❤ = ❤️, text-default emoji fully qualified). */
export type Rx = { t: number; user: string | null; name: string | null; emoji: string; space: string };

const PAGE = 1000;

/** Normalized @handle key, or null for reactions X never named. */
export const userKey = (u: string | null | undefined) => (u ? u.replace(/^@/, "").toLowerCase() : null);

type Filter = { spaces?: string[]; handle?: string };

/**
 * Pages through the host's reactions (RLS keeps it to their own Spaces), several pages at a time.
 * `cap` bounds the work for very large histories; `truncated` says when it was hit.
 */
export async function fetchReactions(
  sb: SB,
  { spaces, handle }: Filter = {},
  cap = 150_000,
): Promise<{ rows: Rx[]; truncated: boolean }> {
  const base = () => {
    let q = sb.from("reactions").select("space_uuid, reacted_at, x_username, x_display_name, emoji");
    if (spaces?.length) q = q.in("space_uuid", spaces);
    if (handle) q = q.ilike("x_username", handle.replace(/[\\%_]/g, (c) => "\\" + c));
    return q;
  };
  let countQ = sb.from("reactions").select("id", { count: "exact", head: true });
  if (spaces?.length) countQ = countQ.in("space_uuid", spaces);
  if (handle) countQ = countQ.ilike("x_username", handle.replace(/[\\%_]/g, (c) => "\\" + c));
  const { count } = await countQ;
  const total = Math.min(count ?? 0, cap);
  const pages = Math.ceil(total / PAGE);
  const rows: Rx[] = [];
  for (let i = 0; i < pages; i += 8) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(8, pages - i) }, (_, j) =>
        base()
          .order("reacted_at")
          .order("id")
          .range((i + j) * PAGE, (i + j) * PAGE + PAGE - 1),
      ),
    );
    for (const { data } of batch) {
      for (const r of data ?? []) {
        rows.push({
          t: +new Date(r.reacted_at as string),
          user: (r.x_username as string | null) || null,
          name: (r.x_display_name as string | null) || null,
          emoji: canonicalEmoji(String(r.emoji ?? "")),
          space: String(r.space_uuid),
        });
      }
    }
  }
  rows.sort((a, b) => a.t - b.t);
  return { rows, truncated: (count ?? 0) > cap };
}

// ---------- peak moments ----------

export type Bucket = {
  t: number;
  n: number;
  unique: number;
  emojis: { emoji: string; n: number }[];
  people: { user: string; name: string | null; n: number }[];
};
export type Peak = { t: number; n: number; lift: number | null; rank: number };

/** Bucket size that keeps a long Space readable: 1 min up to 3 h, then 2 / 5 min. */
export function pickBucketSecs(spanMs: number) {
  const h = spanMs / 3_600_000;
  return h <= 3 ? 60 : h <= 6 ? 120 : 300;
}

function top<K>(m: Map<K, number>, k: number) {
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, k);
}

/** Continuous buckets (empty minutes included) with the top emojis and people in each. */
export function bucketize(rows: Rx[], bucketSecs: number): Bucket[] {
  if (!rows.length) return [];
  const step = bucketSecs * 1000;
  const t0 = Math.floor(rows[0].t / step) * step;
  const t1 = Math.floor(rows[rows.length - 1].t / step) * step;
  const out: Bucket[] = [];
  const acc = new Map<number, { e: Map<string, number>; p: Map<string, { name: string | null; n: number }>; n: number }>();
  for (const r of rows) {
    const k = Math.floor(r.t / step) * step;
    let a = acc.get(k);
    if (!a) acc.set(k, (a = { e: new Map(), p: new Map(), n: 0 }));
    a.n++;
    a.e.set(r.emoji, (a.e.get(r.emoji) || 0) + 1);
    const u = userKey(r.user);
    if (u) {
      const prev = a.p.get(u);
      if (prev) prev.n++;
      else a.p.set(u, { name: r.name, n: 1 });
    }
  }
  for (let t = t0; t <= t1; t += step) {
    const a = acc.get(t);
    if (!a) {
      out.push({ t, n: 0, unique: 0, emojis: [], people: [] });
      continue;
    }
    out.push({
      t,
      n: a.n,
      unique: a.p.size,
      emojis: top(a.e, 5).map(([emoji, n]) => ({ emoji, n })),
      people: [...a.p].sort((x, y) => y[1].n - x[1].n).slice(0, 5).map(([user, v]) => ({ user, name: v.name, n: v.n })),
    });
  }
  return out;
}

/** Top local maxima, at least `minGap` buckets apart, with lift over the Space's typical (median active) minute. */
export function findPeaks(buckets: Bucket[], k = 5, minGap = Math.max(3, Math.round(buckets.length / 15))): Peak[] {
  const active = buckets.map((b) => b.n).filter((n) => n > 0).sort((a, b) => a - b);
  const median = active.length ? active[Math.floor(active.length / 2)] : 0;
  const order = buckets.map((b, i) => i).filter((i) => buckets[i].n > 0).sort((a, b) => buckets[b].n - buckets[a].n);
  const picked: number[] = [];
  for (const i of order) {
    if (picked.length >= k) break;
    if (picked.some((j) => Math.abs(j - i) < minGap)) continue;
    // ignore noise: later peaks must clearly beat a typical minute and be a real fraction of the top one
    if (picked.length && (buckets[i].n < median * 1.5 || buckets[i].n < buckets[picked[0]].n * 0.25)) break;
    picked.push(i);
  }
  return picked.map((i, rank) => ({
    t: buckets[i].t,
    n: buckets[i].n,
    lift: median > 0 ? Math.round((buckets[i].n / median) * 10) / 10 : null,
    rank: rank + 1,
  }));
}

// ---------- sponsor / brand emoji ----------

export type SponsorReport = {
  emoji: string;
  total: number;
  supporters: number;
  allReactions: number;
  allReactors: number;
  shareOfReactions: number | null;
  shareOfReactors: number | null;
  perSupporter: number | null;
  first: number | null;
  last: number | null;
  peak: { t: number; n: number } | null;
  /** per-bucket detail, only when the matches fit in one sitting (≤ 12 h) */
  timeline: Bucket[];
  bucketSecs: number;
  top: { user: string; name: string | null; n: number; spaces: number }[];
  bySpace: { space: string; total: number; supporters: number; reactions: number; reactors: number }[];
};

/** Everything a sponsor asks: how many, how many people, how that compares, and when. Skin tones fold to the base emoji. */
export function sponsorReport(rows: Rx[], emoji: string): SponsorReport {
  const target = baseEmoji(emoji);
  const hits = rows.filter((r) => baseEmoji(r.emoji) === target);
  const allPeople = new Set(rows.map((r) => userKey(r.user)).filter(Boolean) as string[]);
  const people = new Map<string, { name: string | null; n: number; spaces: Set<string> }>();
  for (const r of hits) {
    const u = userKey(r.user);
    if (!u) continue;
    const p = people.get(u) ?? { name: r.name, n: 0, spaces: new Set<string>() };
    p.n++;
    p.spaces.add(r.space);
    if (!p.name && r.name) p.name = r.name;
    people.set(u, p);
  }
  const span = hits.length ? hits[hits.length - 1].t - hits[0].t : 0;
  const single = span <= 12 * 3_600_000;
  const bucketSecs = single ? pickBucketSecs(span) : 60;
  const buckets = single ? bucketize(hits, bucketSecs) : [];
  // busiest minute (or bucket) anywhere, without building a months-long empty timeline
  let peakB: { t: number; n: number } | null = null;
  if (single) peakB = buckets.reduce<Bucket | null>((m, b) => (!m || b.n > m.n ? b : m), null);
  else {
    const m = new Map<number, number>();
    for (const r of hits) {
      const k = Math.floor(r.t / 60000) * 60000;
      m.set(k, (m.get(k) || 0) + 1);
    }
    for (const [k, n] of m) if (!peakB || n > peakB.n) peakB = { t: k, n };
  }
  const spaces = new Map<string, { total: number; sup: Set<string>; reactions: number; reactors: Set<string> }>();
  for (const r of rows) {
    const s = spaces.get(r.space) ?? { total: 0, sup: new Set<string>(), reactions: 0, reactors: new Set<string>() };
    s.reactions++;
    const u = userKey(r.user);
    if (u) s.reactors.add(u);
    if (baseEmoji(r.emoji) === target) {
      s.total++;
      if (u) s.sup.add(u);
    }
    spaces.set(r.space, s);
  }
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
  return {
    emoji: target,
    total: hits.length,
    supporters: people.size,
    allReactions: rows.length,
    allReactors: allPeople.size,
    shareOfReactions: pct(hits.length, rows.length),
    shareOfReactors: pct(people.size, allPeople.size),
    perSupporter: people.size ? Math.round((hits.length / people.size) * 10) / 10 : null,
    first: hits[0]?.t ?? null,
    last: hits[hits.length - 1]?.t ?? null,
    peak: peakB && peakB.n > 0 ? { t: peakB.t, n: peakB.n } : null,
    timeline: buckets,
    bucketSecs,
    top: [...people]
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 100)
      .map(([user, p]) => ({ user, name: p.name, n: p.n, spaces: p.spaces.size })),
    bySpace: [...spaces].map(([space, s]) => ({
      space,
      total: s.total,
      supporters: s.sup.size,
      reactions: s.reactions,
      reactors: s.reactors.size,
    })),
  };
}

// ---------- audience sets, overlap, retention ----------

export type SpaceLite = { id: string; title: string | null; space_id: string; started_at: string };

/** space id -> set of named reactors. */
export function audienceBySpace(rows: Rx[]): Map<string, Map<string, string | null>> {
  const m = new Map<string, Map<string, string | null>>();
  for (const r of rows) {
    const u = userKey(r.user);
    if (!u) continue;
    let s = m.get(r.space);
    if (!s) m.set(r.space, (s = new Map()));
    if (!s.has(u) || (!s.get(u) && r.name)) s.set(u, r.name);
  }
  return m;
}

export type Overlap = { a: string; b: string; shared: number; ofA: number | null; ofB: number | null };

export function overlapMatrix(ids: string[], aud: Map<string, Map<string, string | null>>): Overlap[] {
  const out: Overlap[] = [];
  for (const a of ids) {
    for (const b of ids) {
      if (a === b) continue;
      const A = aud.get(a) ?? new Map();
      const B = aud.get(b) ?? new Map();
      let shared = 0;
      for (const u of A.keys()) if (B.has(u)) shared++;
      out.push({ a, b, shared, ofA: A.size ? Math.round((shared / A.size) * 100) : null, ofB: B.size ? Math.round((shared / B.size) * 100) : null });
    }
  }
  return out;
}

/** People in every one of the given Spaces, and people only in one. */
export function overlapSummary(ids: string[], aud: Map<string, Map<string, string | null>>) {
  const counts = new Map<string, number>();
  for (const id of ids) for (const u of (aud.get(id) ?? new Map()).keys()) counts.set(u, (counts.get(u) || 0) + 1);
  const inAll = [...counts].filter(([, n]) => n === ids.length).map(([u]) => u);
  const onlyOne = new Map<string, number>();
  for (const id of ids) {
    let n = 0;
    for (const u of (aud.get(id) ?? new Map()).keys()) if (counts.get(u) === 1) n++;
    onlyOne.set(id, n);
  }
  return { union: counts.size, inAll, onlyOne };
}

export type CohortRow = {
  space: SpaceLite;
  reactors: number;
  newcomers: number;
  returning: number;
  /** % of this Space's reactors who reacted again k Spaces later (k = 1..horizon). null = that Space hasn't happened yet. */
  later: (number | null)[];
  /** % who came back to any later Space. */
  ever: number | null;
};

/** Spaces oldest → newest. */
export function cohorts(spaces: SpaceLite[], aud: Map<string, Map<string, string | null>>, horizon = 4): CohortRow[] {
  const seen = new Set<string>();
  const rows: CohortRow[] = [];
  spaces.forEach((s, i) => {
    const A = aud.get(s.id) ?? new Map();
    let newcomers = 0;
    for (const u of A.keys()) if (!seen.has(u)) newcomers++;
    const later: (number | null)[] = [];
    for (let k = 1; k <= horizon; k++) {
      const next = spaces[i + k];
      if (!next || !A.size) {
        later.push(null);
        continue;
      }
      const B = aud.get(next.id) ?? new Map();
      let n = 0;
      for (const u of A.keys()) if (B.has(u)) n++;
      later.push(Math.round((n / A.size) * 100));
    }
    let ever: number | null = null;
    if (i < spaces.length - 1 && A.size) {
      const after = new Set<string>();
      for (const sp of spaces.slice(i + 1)) for (const u of (aud.get(sp.id) ?? new Map()).keys()) after.add(u);
      let n = 0;
      for (const u of A.keys()) if (after.has(u)) n++;
      ever = Math.round((n / A.size) * 100);
    }
    rows.push({ space: s, reactors: A.size, newcomers, returning: A.size - newcomers, later, ever });
    for (const u of A.keys()) seen.add(u);
  });
  return rows;
}

export type Person = {
  user: string;
  name: string | null;
  spaces: number;
  reactions: number;
  first: number;
  last: number;
  /** consecutive most-recent Spaces attended, counting back from the latest Space */
  streak: number;
  /** Spaces since they last reacted (0 = reacted in the latest) */
  gap: number;
  favorite: string | null;
};

/** One row per named reactor across the given Spaces (oldest → newest). */
export function people(spaces: SpaceLite[], rows: Rx[]): Person[] {
  const idx = new Map(spaces.map((s, i) => [s.id, i]));
  const m = new Map<string, { name: string | null; sp: Set<number>; n: number; first: number; last: number; e: Map<string, number> }>();
  for (const r of rows) {
    const u = userKey(r.user);
    const i = idx.get(r.space);
    if (!u || i == null) continue;
    let p = m.get(u);
    if (!p) m.set(u, (p = { name: r.name, sp: new Set(), n: 0, first: r.t, last: r.t, e: new Map() }));
    p.sp.add(i);
    p.n++;
    if (r.t < p.first) p.first = r.t;
    if (r.t > p.last) p.last = r.t;
    if (!p.name && r.name) p.name = r.name;
    p.e.set(r.emoji, (p.e.get(r.emoji) || 0) + 1);
  }
  const lastIdx = spaces.length - 1;
  return [...m].map(([user, p]) => {
    let streak = 0;
    for (let i = lastIdx; i >= 0 && p.sp.has(i); i--) streak++;
    const latest = Math.max(...p.sp);
    return {
      user,
      name: p.name,
      spaces: p.sp.size,
      reactions: p.n,
      first: p.first,
      last: p.last,
      streak,
      gap: lastIdx - latest,
      favorite: top(p.e, 1)[0]?.[0] ?? null,
    };
  });
}

export const pctOf = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);

/** "a,b,c" or ["a","b"] → unique UUIDs only. */
export function parseIds(v: string | string[] | undefined, max = 50): string[] {
  const raw = (Array.isArray(v) ? v.join(",") : v ?? "").split(",").map((s) => s.trim());
  const ok = raw.filter((s) => /^[0-9a-f-]{36}$/i.test(s));
  return [...new Set(ok)].slice(0, max);
}

export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Dense buckets from per-minute counts (the public timeline only has counts, no names or emoji). */
export function rebin(points: { t: number; n: number }[], bucketSecs: number): Bucket[] {
  if (!points.length) return [];
  const step = bucketSecs * 1000;
  const acc = new Map<number, number>();
  for (const p of points) {
    const k = Math.floor(p.t / step) * step;
    acc.set(k, (acc.get(k) || 0) + p.n);
  }
  const keys = [...acc.keys()];
  const t0 = Math.min(...keys);
  const t1 = Math.max(...keys);
  const out: Bucket[] = [];
  for (let t = t0; t <= t1; t += step) out.push({ t, n: acc.get(t) || 0, unique: 0, emojis: [], people: [] });
  return out;
}
