import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = SupabaseClient<any, any, any>;

export type EmptySpace = { id: string; space_id: string; title: string | null };

const QUIET_MS = 60 * 60 * 1000; // never touch a Space with activity in the last hour (it may be live)

async function inBatches<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

/**
 * Spaces that hold nothing we captured: no reactions, no listener samples, not shared, not tied to a giveaway
 * or allowlist. Runs as the signed-in host, so RLS keeps it to their own Spaces. Each candidate is re-checked
 * against the reactions table row count, not just the cached counter, before it is ever listed.
 */
export async function findEmptySpaces(sb: SB): Promise<EmptySpace[]> {
  const { data } = await sb
    .from("spaces")
    .select("id, space_id, title, last_activity_at, started_at, share_public, total_reactions, peak_listeners")
    .eq("total_reactions", 0)
    .or("peak_listeners.is.null,peak_listeners.eq.0")
    .limit(1000);
  const now = Date.now();
  const cands = (data ?? []).filter((s) => {
    if (s.share_public) return false;
    const last = +new Date(s.last_activity_at ?? s.started_at ?? 0);
    return now - last > QUIET_MS;
  });
  if (!cands.length) return [];
  const ids = cands.map((s) => String(s.id));

  const withReactions = await inBatches(ids, 25, async (id) => {
    const { count, error } = await sb.from("reactions").select("id", { count: "exact", head: true }).eq("space_uuid", id);
    return error || (count ?? 0) > 0 ? id : null; // on any doubt, keep the Space
  });
  const used = new Set(withReactions.filter(Boolean) as string[]);

  for (const table of ["giveaways", "claim_campaigns"]) {
    for (let i = 0; i < ids.length; i += 100) {
      const { data: rows, error } = await sb.from(table).select("space_uuid").in("space_uuid", ids.slice(i, i + 100));
      if (error) ids.forEach((id) => used.add(id));
      for (const r of rows ?? []) used.add(String(r.space_uuid));
    }
  }
  return cands
    .filter((s) => !used.has(String(s.id)))
    .map((s) => ({ id: String(s.id), space_id: String(s.space_id), title: (s.title as string | null) ?? null }));
}
