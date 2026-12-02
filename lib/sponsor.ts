import { getUser } from "./supabase/server";
import { baseEmoji, normalizeEmoji } from "./emoji";
import { fetchReactions, parseIds, sponsorReport, type SpaceLite } from "./stats";

export type SponsorQuery = { brand: string; emoji: string | null; spaceIds: string[]; all: boolean };

export function parseSponsorQuery(sp: Record<string, string | string[] | undefined>): SponsorQuery {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const brand = one(sp.brand).trim().slice(0, 80);
  const e = normalizeEmoji(one(sp.emoji));
  const rawSpaces = one(sp.spaces);
  return { brand, emoji: e ? baseEmoji(e) : null, spaceIds: parseIds(rawSpaces), all: rawSpaces === "all" };
}

/** Loads the host's Spaces and, when an emoji is chosen, the sponsor report for the chosen Spaces. */
export async function loadSponsor(q: SponsorQuery) {
  const { supabase } = await getUser();
  const { data: spacesData } = await supabase
    .from("spaces")
    .select("id, space_id, title, started_at, peak_listeners")
    .order("started_at", { ascending: false })
    .limit(200);
  const spaces = (spacesData ?? []) as (SpaceLite & { peak_listeners: number })[];
  const chosen = q.all ? spaces.map((s) => s.id) : q.spaceIds.filter((id) => spaces.some((s) => s.id === id));
  const ids = chosen.length ? chosen : spaces.slice(0, 1).map((s) => s.id);
  const { rows, truncated } = ids.length ? await fetchReactions(supabase, { spaces: ids }) : { rows: [], truncated: false };
  const seen = [...new Set(rows.map((r) => baseEmoji(r.emoji)))];
  const report = q.emoji ? sponsorReport(rows, q.emoji) : null;
  return { spaces, ids, rows, truncated, seen, report };
}
