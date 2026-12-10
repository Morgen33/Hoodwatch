import { createClient } from "@supabase/supabase-js";
import { cache } from "react";
import { SUPABASE_KEY, SUPABASE_URL } from "./supabase/env";
import { mergeEmojiTallies, mergeLeaderboard } from "./emoji";

export type PublicSpace = {
  found: true;
  title: string | null;
  space_id: string;
  started_at: string;
  ended_at: string | null;
  last_activity: string;
  live: boolean;
  peak_listeners: number;
  host: { handle: string | null; name: string | null; avatar: string | null };
  total: number;
  unique: number;
  emojis: { emoji: string; n: number; people: number }[];
  leaderboard: { username: string; display_name: string | null; total: number; emojis: Record<string, number> }[];
};

// Anonymous read: the public page never depends on who's looking at it.
export const getPublicSpace = cache(async (slug: string): Promise<PublicSpace | null> => {
  if (!/^[a-f0-9]{6,32}$/.test(slug)) return null;
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const { data } = await sb.rpc("public_space", { p_slug: slug });
  if (!data || !(data as { found: boolean }).found) return null;
  const space = data as PublicSpace;
  return {
    ...space,
    emojis: mergeEmojiTallies(space.emojis ?? []),
    leaderboard: mergeLeaderboard(space.leaderboard ?? []),
  };
});

/**
 * Reactions per minute for a public Space, from the read-only public_space_timeline function.
 * Returns null if that function isn't installed yet, so the page simply leaves the timeline out.
 */
export const getPublicTimeline = cache(async (slug: string): Promise<{ t: number; n: number }[] | null> => {
  if (!/^[a-f0-9]{6,32}$/.test(slug)) return null;
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const { data, error } = await sb.rpc("public_space_timeline", { p_slug: slug });
  if (error || !Array.isArray(data)) return null;
  return (data as { t: string; n: number }[]).map((r) => ({ t: +new Date(r.t), n: Number(r.n) || 0 }));
});

/** The small, public-safe slice the live tick and embeds poll for. */
export function liveSlice(s: PublicSpace, top = 5) {
  return {
    live: s.live,
    title: s.title,
    total: s.total,
    unique: s.unique,
    peak_listeners: s.peak_listeners,
    last_activity: s.last_activity,
    emojis: s.emojis.slice(0, 6).map((e) => ({ emoji: e.emoji, n: e.n })),
    top: s.leaderboard.slice(0, top).map((u) => ({ username: u.username, display_name: u.display_name, total: u.total })),
  };
}
export type LiveSlice = ReturnType<typeof liveSlice>;

/**
 * Whether a public Space's host has the paid plan (the embeddable leaderboard is a paid feature).
 * Returns true when billing isn't enforced yet or the check isn't installed, so nothing breaks before launch.
 */
export const embedAllowed = cache(async (slug: string): Promise<boolean> => {
  const { paywallEnforced } = await import("./billing/entitlements");
  if (!paywallEnforced()) return true;
  if (!/^[a-f0-9]{6,32}$/.test(slug)) return false;
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  // v2 also counts the plan unlocked by holding HER ERA; fall back to the original if it isn't installed yet.
  let { data, error } = await sb.rpc("tappedin_public_space_plan_v2", { p_slug: slug });
  if (error) ({ data, error } = await sb.rpc("tappedin_public_space_plan", { p_slug: slug }));
  if (error) return true;
  // One paid plan: older rows may say "host", newer ones "pro". Anything but free gets the embed.
  return data === "pro" || data === "host";
});
