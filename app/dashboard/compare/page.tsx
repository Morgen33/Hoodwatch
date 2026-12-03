import Link from "next/link";
import { profileHref } from "@/components/PersonLink";
import { getUser } from "@/lib/supabase/server";
import { fmtNum } from "@/lib/format";
import { fetchReactions, audienceBySpace, overlapMatrix, overlapSummary, parseIds, one, type SpaceLite } from "@/lib/stats";
import type { Analytics } from "@/components/SpaceInsights";
import { SpacePicker } from "@/components/SpacePicker";
import { LocalTime } from "@/components/LocalTime";
import { CopyButton } from "@/components/CopyButton";
import { lockedFor } from "@/components/billing/Gate";

export const metadata = { title: "Compare Spaces — Tapped In" };

// Distinct, CVD-friendly hues for the emoji mix (on the dark surface).
const MIX = ["#c6ff3d", "#5f86e6", "#ff9f43", "#e45bd0", "#3ec7b4", "#f4d03f", "#a78bfa", "#ff6b6b"];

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
  const allEmoji = new Map<string, number>();
  for (const st of stats) for (const [e, n] of st.emojis) allEmoji.set(e, (allEmoji.get(e) || 0) + n);
  const topEmoji = [...allEmoji].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([e]) => e);
  const matrix = overlapMatrix(chosen.map((s) => s.id), aud);
  const summary = overlapSummary(chosen.map((s) => s.id), aud);
  const label = (s: Sp) => s.title || `Space ${s.space_id}`;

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
                  {chosen.map((s) => (
                    <th key={s.id} className="min-w-[150px]">
                      <Link className="font-semibold hover:underline" style={{ color: "var(--text)" }} href={`/dashboard/spaces/${s.id}`}>{label(s)}</Link>
                      <div className="text-xs muted font-normal"><LocalTime t={s.started_at} fmt="day" /></div>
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

          {topEmoji.length > 0 && (
            <section className="card space-y-3">
              <div className="font-bold">Emoji mix</div>
              <div className="flex flex-wrap gap-3 text-sm">
                {topEmoji.map((e, i) => (
                  <span key={e} className="inline-flex items-center gap-1.5">
                    <span className="inline-block w-3 h-3 rounded-sm" style={{ background: MIX[i] }} />
                    <span className="emoji">{e}</span>
                  </span>
                ))}
                <span className="inline-flex items-center gap-1.5 muted"><span className="inline-block w-3 h-3 rounded-sm" style={{ background: "var(--line)" }} />other</span>
              </div>
              <div className="space-y-2">
                {stats.map((st) => {
                  const other = st.total - topEmoji.reduce((a, e) => a + (st.emojis.get(e) || 0), 0);
                  return (
                    <div key={st.s.id} className="grid grid-cols-[minmax(0,180px)_1fr] items-center gap-3 text-sm">
                      <span className="truncate">{label(st.s)}</span>
                      <div className="flex h-5 rounded-md overflow-hidden" style={{ background: "var(--panel-2)" }} title={`${fmtNum(st.total)} reactions`}>
                        {st.total > 0 && topEmoji.map((e, i) => {
                          const n = st.emojis.get(e) || 0;
                          return n ? <div key={e} style={{ width: `${(n / st.total) * 100}%`, background: MIX[i] }} title={`${e} ${fmtNum(n)} (${Math.round((n / st.total) * 100)}%)`} /> : null;
                        })}
                        {other > 0 && <div style={{ width: `${(other / st.total) * 100}%`, background: "var(--line)" }} title={`other ${fmtNum(other)}`} />}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {chosen.length > 1 && (
            <section className="card space-y-4">
              <div>
                <div className="font-bold">Audience overlap</div>
                <p className="text-sm muted">Each cell: how many of the row Space&apos;s reactors also reacted in the column Space.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th></th>
                      {chosen.map((s) => <th key={s.id} className="min-w-[120px]">{label(s)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {chosen.map((a) => (
                      <tr key={a.id}>
                        <td className="font-semibold text-sm max-w-[200px] truncate">{label(a)}</td>
                        {chosen.map((b) => {
                          if (a.id === b.id) return <td key={b.id} className="muted text-sm">{fmtNum(aud.get(a.id)?.size ?? 0)} people</td>;
                          const o = matrix.find((m) => m.a === a.id && m.b === b.id)!;
                          const heat = (o.ofA ?? 0) / 100;
                          return (
                            <td key={b.id} style={{ background: `color-mix(in srgb, var(--accent) ${Math.round(heat * 45)}%, transparent)` }}>
                              <b>{o.ofA ?? 0}%</b> <span className="text-xs muted">({fmtNum(o.shared)})</span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl p-3" style={{ background: "var(--panel-2)" }}>
                  <div className="label">Different people</div>
                  <div className="text-2xl font-extrabold">{fmtNum(summary.union)}</div>
                  <div className="text-xs muted">reacted in at least one</div>
                </div>
                <div className="rounded-xl p-3" style={{ background: "var(--panel-2)" }}>
                  <div className="label">In all {chosen.length}</div>
                  <div className="text-2xl font-extrabold">{fmtNum(summary.inAll.length)}</div>
                  <div className="text-xs muted">your core for these Spaces</div>
                </div>
                <div className="rounded-xl p-3" style={{ background: "var(--panel-2)" }}>
                  <div className="label">Only in one</div>
                  <div className="text-2xl font-extrabold">{fmtNum([...summary.onlyOne.values()].reduce((a, b) => a + b, 0))}</div>
                  <div className="text-xs muted">{chosen.map((s) => `${fmtNum(summary.onlyOne.get(s.id) ?? 0)}`).join(" / ")} by Space</div>
                </div>
              </div>
              {summary.inAll.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="label">Showed up to all {chosen.length}</div>
                    <span className="ml-auto"><CopyButton text={summary.inAll.map((u) => "@" + u).join(" ")} label="Copy @handles" /></span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-sm">
                    {summary.inAll.slice(0, 60).map((u) => (
                      <Link key={u} className="rounded-full px-2.5 py-1 hover:opacity-80" style={{ background: "var(--panel-2)" }} href={profileHref(u)}>@{u}</Link>
                    ))}
                    {summary.inAll.length > 60 && <span className="muted text-sm self-center">+{summary.inAll.length - 60} more</span>}
                  </div>
                </div>
              )}
            </section>
          )}
          {rx.truncated && <p className="text-xs muted">Very large history: overlap uses the first 150,000 reactions in these Spaces.</p>}
        </>
      )}
    </div>
  );
}
