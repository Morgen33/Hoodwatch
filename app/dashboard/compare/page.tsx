import Link from "next/link";
import { getUser } from "@/lib/supabase/server";
import { fmtNum } from "@/lib/format";
import { fetchReactions, audienceBySpace, overlapMatrix, overlapSummary, parseIds, one, type SpaceLite } from "@/lib/stats";
import type { Analytics } from "@/components/SpaceInsights";
import { SpacePicker } from "@/components/SpacePicker";
import { LocalTime } from "@/components/LocalTime";
import { EmojiMix } from "@/components/compare/EmojiMix";
import { AudienceOverlap } from "@/components/compare/AudienceOverlap";
import { SpaceChip } from "@/components/compare/SpaceChip";
import { cleanTitle, fullTitle } from "@/components/compare/labels";
import { lockedFor } from "@/components/billing/Gate";

export const metadata = { title: "Compare Spaces — Tapped In" };

type Sp = SpaceLite & { ended_at: string | null; peak_listeners: number; total_reactions: number };

export default async function Compare({ searchParams }: PageProps<"/dashboard/compare">) {
  const locked = await lockedFor("compare");
  if (locked) return locked;
  const { supabase } = await getUser();
  const sp = await searchParams;
  const { data } = await supabase
    .from("spaces")
    .select("id, space_id, title, started_at, ended_at, peak_listeners, total_reactions")
    .order("started_at", { ascending: false })
    .limit(200);
  const spaces = (data ?? []) as Sp[];
  const asked = parseIds(one(sp.ids), 6).filter((id) => spaces.some((s) => s.id === id));
  const ids = asked.length ? asked : spaces.slice(0, 3).map((s) => s.id);
  // oldest first reads left → right in time
  const chosen = ids.map((id) => spaces.find((s) => s.id === id)!).sort((a, b) => +new Date(a.started_at) - +new Date(b.started_at));

  const [rx, analytics] = await Promise.all([
    chosen.length ? fetchReactions(supabase, { spaces: chosen.map((s) => s.id) }) : Promise.resolve({ rows: [], truncated: false }),
    Promise.all(chosen.map((s) => supabase.rpc("space_analytics", { p_space: s.id }).then((r) => (r.data as Analytics | null) ?? null))),
  ]);
  const aud = audienceBySpace(rx.rows);
  const stats = chosen.map((s, i) => {
    const rows = rx.rows.filter((r) => r.space === s.id);
    const emojis = new Map<string, number>();
    for (const r of rows) emojis.set(r.emoji, (emojis.get(r.emoji) || 0) + 1);
    const a = analytics[i];
    const unique = aud.get(s.id)?.size ?? 0;
    return { s, a, total: rows.length, unique, emojis };
  });
  const matrix = overlapMatrix(chosen.map((s) => s.id), aud);
  const summary = overlapSummary(chosen.map((s) => s.id), aud);

  type Row = { label: string; values: (number | null)[]; fmt?: (n: number) => string; best?: "max" | "min" | null; hint?: string };
  const pct = (n: number) => `${n}%`;
  const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);
  const rows: Row[] = [
    { label: "Duration", values: stats.map((x) => x.a?.duration_min ?? null), fmt: dur, best: null },
    { label: "Reactions", values: stats.map((x) => x.total) },
    { label: "People who reacted", values: stats.map((x) => x.unique) },
    { label: "Peak listeners", values: stats.map((x) => x.s.peak_listeners || null) },
    { label: "Engagement rate", values: stats.map((x) => x.a?.engagement_rate ?? null), fmt: pct, hint: "of peak listeners reacted" },
    { label: "Reactions / min", values: stats.map((x) => x.a?.reactions_per_min ?? null) },
    { label: "Per reactor", values: stats.map((x) => x.a?.avg_per_reactor ?? null) },
    { label: "Busiest minute", values: stats.map((x) => x.a?.peak_minute?.n ?? null) },
    { label: "New faces", values: stats.map((x) => x.a?.new_reactors ?? null) },
    { label: "Came back", values: stats.map((x) => x.a?.returning_reactors ?? null), hint: "had reacted in an earlier Space" },
    { label: "Top 10 share", values: stats.map((x) => x.a?.top10_share ?? null), fmt: pct, best: "min", hint: "lower = engagement spread wider" },
    { label: "Total listeners (X)", values: stats.map((x) => x.a?.total_live_listeners ?? null) },
    { label: "Replay plays (X)", values: stats.map((x) => x.a?.total_replay_watched ?? null) },
  ].filter((r) => r.values.some((v) => v != null)) as Row[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-black tracking-tight">Compare Spaces</h1>
        <p className="muted mt-1">Side by side: size, engagement, emoji mix, and how much of the audience is the same people.</p>
      </div>

      {!spaces.length ? (
        <div className="card muted">Track a couple of Spaces first, then compare them here.</div>
      ) : (
        <SpacePicker path="/dashboard/compare" spaces={spaces} selected={ids} />
      )}

      {chosen.length > 0 && (
        <>
          <section className="card p-0 overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="w-48"></th>
                  {chosen.map((s, i) => (
                    <th key={s.id} className="min-w-[170px]">
                      <div className="flex items-center gap-2">
                        <SpaceChip i={i} title={fullTitle(s)} />
                        <div className="min-w-0">
                          <Link className="block max-w-[170px] truncate font-semibold hover:underline" style={{ color: "var(--text)" }} href={`/dashboard/spaces/${s.id}`} title={fullTitle(s)}>{cleanTitle(s, 28)}</Link>
                          <div className="text-xs muted font-normal"><LocalTime t={s.started_at} fmt="day" /></div>
                        </div>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const nums = r.values.filter((v): v is number => v != null);
                  const best = r.best === null || nums.length < 2 || nums.every((v) => v === nums[0]) ? null : r.best === "min" ? Math.min(...nums) : Math.max(...nums);
                  return (
                    <tr key={r.label}>
                      <td>
                        <div className="text-sm">{r.label}</div>
                        {r.hint && <div className="text-xs muted">{r.hint}</div>}
                      </td>
                      {r.values.map((v, i) => (
                        <td key={i} className="font-bold text-base" style={v != null && v === best ? { color: "var(--accent)" } : undefined}>
                          {v == null ? <span className="muted font-normal">—</span> : r.fmt ? r.fmt(v) : fmtNum(v)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="px-4 py-3 text-xs muted border-t" style={{ borderColor: "var(--line)" }}>Highlighted = best in the row.</p>
          </section>

          <EmojiMix spaces={stats.map((st) => ({ ...st.s, total: st.total, emojis: st.emojis }))} />

          {chosen.length > 1 && (
            <AudienceOverlap spaces={chosen} sizes={chosen.map((s) => aud.get(s.id)?.size ?? 0)} matrix={matrix} summary={summary} />
          )}
          {rx.truncated && <p className="text-xs muted">Very large history: overlap uses the first 150,000 reactions in these Spaces.</p>}
        </>
      )}
    </div>
  );
}
