import { getUser } from "./supabase/server";
import type { Summary } from "./types";
import { mergeEmojiTallies, mergeLeaderboard } from "./emoji";
import { bucketize, fetchReactions, findPeaks, pickBucketSecs, type Bucket, type Peak } from "./stats";

export type RecapData = {
  space: { id: string; title: string | null; space_id: string; started_at: string; ended_at: string | null; last_activity_at: string | null; peak_listeners: number; share_slug: string | null; share_public: boolean };
  host: string | null;
  s: Summary;
  buckets: Bucket[];
  bucketSecs: number;
  peaks: Peak[];
  minutes: number | null;
};

/** Everything a Space recap needs. RLS keeps it to the signed-in host's own Spaces. */
export async function loadRecap(id: string, withTimeline = true): Promise<RecapData | null> {
  const { supabase, user } = await getUser();
  if (!user) return null;
  const [{ data: space }, { data: profile }, { data: summary }, rx] = await Promise.all([
    supabase.from("spaces").select("id, title, space_id, started_at, ended_at, last_activity_at, peak_listeners, share_slug, share_public").eq("id", id).maybeSingle(),
    supabase.from("profiles").select("x_handle").eq("id", user.id).maybeSingle(),
    supabase.rpc("space_summary", { p_space: id }),
    withTimeline ? fetchReactions(supabase, { spaces: [id] }, 200_000) : Promise.resolve({ rows: [], truncated: false }),
  ]);
  if (!space) return null;
  const raw = (summary as Summary | null) ?? { total: 0, unique: 0, bucket_secs: 60, leaderboard: [], emojis: [], timeline: [], occupancy: [] };
  const s: Summary = { ...raw, emojis: mergeEmojiTallies(raw.emojis ?? []), leaderboard: mergeLeaderboard(raw.leaderboard ?? []) };
  const span = rx.rows.length ? rx.rows[rx.rows.length - 1].t - rx.rows[0].t : 0;
  const bucketSecs = pickBucketSecs(span);
  const buckets = bucketize(rx.rows, bucketSecs);
  const end = space.ended_at ?? space.last_activity_at;
  const minutes = end ? Math.max(1, Math.round((+new Date(end) - +new Date(space.started_at)) / 60_000)) : null;
  return { space, host: profile?.x_handle ?? null, s, buckets, bucketSecs, peaks: findPeaks(buckets, 3), minutes };
}

export const CARDS = ["top", "stats", "peak", "emojis", "share"] as const;
export type Card = (typeof CARDS)[number];
export const SIZES = { landscape: [1200, 675], square: [1080, 1080], classic: [1200, 900] } as const;
export type Size = keyof typeof SIZES;

/** Formats a time in the viewer's zone (passed from the browser); falls back to UTC with a label. */
export function zoneClock(t: number, tz: string | null) {
  try {
    if (tz) {
      const time = new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
      const zone = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(new Date(t)).find((p) => p.type === "timeZoneName")?.value;
      return zone ? `${time} ${zone}` : time;
    }
  } catch {}
  return new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }) + " UTC";
}

export function fmtDuration(min: number | null) {
  if (!min) return null;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h ${m ? `${m}m` : ""}`.trim() : `${m} min`;
}
