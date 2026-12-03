import Link from "next/link";
import { chainLabel } from "@/lib/chains";
import { notFound } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { fmtNum } from "@/lib/format";
import { fetchReactions, people, pctOf, userKey, type SpaceLite } from "@/lib/stats";
import { LocalTime } from "@/components/LocalTime";
import { CopyButton } from "@/components/CopyButton";
import { SupporterNotes } from "./SupporterNotes";
import { lockedFor } from "@/components/billing/Gate";

export async function generateMetadata({ params }: PageProps<"/dashboard/supporters/[handle]">) {
  const { handle } = await params;
  return { title: `@${decodeURIComponent(handle)} — Tapped In` };
}

type SpaceRow = SpaceLite & { total_reactions: number | null; ended_at: string | null; last_activity_at: string | null };

export default async function Supporter({ params }: PageProps<"/dashboard/supporters/[handle]">) {
  const locked = await lockedFor("supporters");
  if (locked) return locked;
  const handle = decodeURIComponent((await params).handle).replace(/^@/, "");
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) notFound();
  const key = userKey(handle)!;
  const { supabase } = await getUser();

  const [{ data: sp }, rx, { data: wins }, { data: claims }] = await Promise.all([
    supabase.from("spaces").select("id, space_id, title, started_at, ended_at, last_activity_at, total_reactions").order("started_at", { ascending: false }).limit(200),
    fetchReactions(supabase, { handle }, 50_000),
    supabase.from("giveaways").select("id, space_uuid, emoji_filter, drawn_at, winner_username, entrants").ilike("winner_username", handle).order("drawn_at", { ascending: false }).limit(50),
    supabase.from("claims").select("wallet, chain, created_at, claim_campaigns(id, title)").ilike("x_username", handle).order("created_at", { ascending: false }).limit(50),
  ]);
  const all = ((sp ?? []) as SpaceRow[]).slice().reverse(); // oldest → newest
  const rows = rx.rows.filter((r) => userKey(r.user) === key);
  const byId = new Map(all.map((s) => [s.id, s]));
  // Spaces that had any reactions count as "your Spaces" for attendance and streaks.
  const active = all.filter((s) => (s.total_reactions ?? 0) > 0 || rows.some((r) => r.space === s.id));
  const me = people(active, rows)[0];
  const name = rows.find((r) => r.name)?.name ?? null;

  const per = new Map<string, { n: number; e: Map<string, number>; first: number; last: number }>();
  const emo = new Map<string, number>();
  for (const r of rows) {
    let p = per.get(r.space);
    if (!p) per.set(r.space, (p = { n: 0, e: new Map(), first: r.t, last: r.t }));
    p.n++;
    p.e.set(r.emoji, (p.e.get(r.emoji) || 0) + 1);
    p.last = Math.max(p.last, r.t);
    emo.set(r.emoji, (emo.get(r.emoji) || 0) + 1);
  }
  const history = [...per].map(([id, p]) => ({ space: byId.get(id), ...p })).filter((h) => h.space).sort((a, b) => b.first - a.first);
  const emojis = [...emo].sort((a, b) => b[1] - a[1]);
  const maxE = emojis[0]?.[1] ?? 1;
  const strip = active.slice(-30);
  const n = active.length;
  const regularMin = Math.max(3, Math.ceil(n * 0.5));
  const badges: [string, boolean][] = me
    ? [
        ["Regular", n >= 3 && me.spaces >= regularMin],
        [`${me.streak}-Space streak`, me.streak >= 3],
        ["Lapsed", me.spaces >= 3 && me.gap >= 3],
        ["New", me.spaces === 1 && me.gap === 0],
      ]
    : [];
  // When in a Space they tend to react: early, middle or late third of it.
  const phase = [0, 0, 0];
  for (const r of rows) {
    const s0 = byId.get(r.space);
    if (!s0) continue;
    const start = +new Date(s0.started_at);
    const end = Math.max(+new Date(s0.ended_at ?? s0.last_activity_at ?? 0), per.get(r.space)!.last, start + 60_000);
    phase[Math.max(0, Math.min(2, Math.floor(((r.t - start) / (end - start)) * 3)))]++;
  }
  const phaseTotal = phase.reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/regulars" className="text-sm muted hover:underline">← Regulars</Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-black tracking-tight">{name || handle}</h1>
          <span className="muted text-lg">@{handle}</span>
          {badges.filter(([, on]) => on).map(([b]) => <span key={b} className="pill pill-live">{b}</span>)}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <a className="btn" href={`https://x.com/${handle}`} target="_blank" rel="noreferrer">Open on X</a>
          <CopyButton text={`@${handle}`} label="Copy @handle" />
          {history[0] && <Link className="btn" href={`/dashboard/spaces/${history[0].space!.id}`}>Latest Space</Link>}
        </div>
      </div>

      {!me ? (
        <div className="card muted">No reactions from @{handle} in your Spaces yet.</div>
      ) : (
        <>
          <section className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Tile label="Spaces" value={fmtNum(me.spaces)} sub={`${pctOf(me.spaces, n) ?? 0}% of your ${fmtNum(n)} Spaces`} />
            <Tile label="Reactions" value={fmtNum(me.reactions)} sub={`${fmtNum(Math.round(me.reactions / me.spaces))} per Space`} />
            <Tile label="Streak" value={me.streak ? `${me.streak}` : "0"} sub={me.gap ? `last seen ${me.gap} Space${me.gap === 1 ? "" : "s"} ago` : "in your latest Space"} />
            <Tile label="First seen" value={<LocalTime t={me.first} fmt="date" />} sub={<>last <LocalTime t={me.last} fmt="date" /></>} />
          </section>
          {rx.truncated && <p className="text-xs muted -mt-3">Showing their first 50,000 reactions.</p>}

          <section className="card space-y-3">
            <div className="flex items-baseline gap-2">
              <div className="font-bold">Attendance</div>
              <span className="text-xs muted ml-auto">last {strip.length} Spaces · filled = reacted</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {strip.map((s) => {
                const p = per.get(s.id);
                return (
                  <Link
                    key={s.id}
                    href={`/dashboard/spaces/${s.id}`}
                    title={`${s.title || "Space"} · ${p ? `${p.n} reactions` : "didn't react"}`}
                    className="w-6 h-6 rounded-md"
                    style={p ? { background: "var(--accent)", opacity: 0.45 + 0.55 * Math.min(1, p.n / Math.max(1, ...[...per.values()].map((x) => x.n))) } : { background: "var(--panel-2)", border: "1px solid var(--line)" }}
                  />
                );
              })}
            </div>
            <div className="flex justify-between text-xs muted">
              <LocalTime t={strip[0]?.started_at} fmt="date" />
              <LocalTime t={strip[strip.length - 1]?.started_at} fmt="date" />
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="card space-y-2">
              <div className="font-bold">Favorite reactions</div>
              {emojis.slice(0, 8).map(([e, c]) => (
                <div key={e} className="flex items-center gap-3 text-sm">
                  <span className="emoji text-xl w-7 text-center">{e}</span>
                  <div className="flex-1 h-2.5 rounded-full overflow-hidden" style={{ background: "var(--panel-2)" }}>
                    <div className="h-full rounded-full" style={{ width: `${Math.max(3, (c / maxE) * 100)}%`, background: "var(--accent)" }} />
                  </div>
                  <span className="font-bold tabular-nums w-14 text-right">{fmtNum(c)}</span>
                </div>
              ))}
              {phaseTotal > 0 && (
                <div className="pt-3">
                  <div className="label mb-1.5">When they react</div>
                  <div className="flex h-3 rounded-full overflow-hidden">
                    {phase.map((v, i) => (
                      <div key={i} style={{ width: `${(v / phaseTotal) * 100}%`, background: ["#5f86e6", "#f2a39a", "#a3213a"][i] }} />
                    ))}
                  </div>
                  <div className="mt-1.5 flex justify-between text-xs muted">
                    <span>early {pctOf(phase[0], phaseTotal)}%</span>
                    <span>middle {pctOf(phase[1], phaseTotal)}%</span>
                    <span>late {pctOf(phase[2], phaseTotal)}%</span>
                  </div>
                </div>
              )}
            </section>

            <section className="card space-y-3">
              <div className="font-bold">Giveaways and allowlists</div>
              {!wins?.length && !claims?.length && <p className="text-sm muted">No giveaway wins or wallet claims yet.</p>}
              {!!wins?.length && (
                <div>
                  <div className="label mb-1">Won {wins.length} giveaway{wins.length === 1 ? "" : "s"}</div>
                  <ul className="space-y-1 text-sm">
                    {wins.map((g) => (
                      <li key={g.id} className="flex gap-2">
                        <Link className="hover:underline truncate" href={`/dashboard/spaces/${g.space_uuid}`}>{byId.get(g.space_uuid)?.title || "Space"}</Link>
                        <span className="muted ml-auto shrink-0">{g.emoji_filter ? <span className="emoji">{g.emoji_filter}</span> : "all"} · {(g.entrants as string[] | null)?.length ?? 0} in the draw · <LocalTime t={g.drawn_at} fmt="date" /></span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {!!claims?.length && (
                <div>
                  <div className="label mb-1">Wallet claims</div>
                  <ul className="space-y-1 text-sm">
                    {claims.map((c, i) => {
                      const camp = (Array.isArray(c.claim_campaigns) ? c.claim_campaigns[0] : c.claim_campaigns) as { id: string; title: string } | null;
                      return (
                        <li key={i} className="flex gap-2 min-w-0">
                          {camp ? <Link className="hover:underline truncate" href={`/dashboard/campaigns/${camp.id}`}>{camp.title}</Link> : <span>Allowlist</span>}
                          <span className="muted ml-auto font-mono text-xs shrink-0">{chainLabel(c.chain)} · {String(c.wallet).slice(0, 6)}…{String(c.wallet).slice(-4)}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>
          </div>

          <section className="card p-0 overflow-x-auto">
            <div className="px-4 pt-4 pb-2 font-bold">Space history</div>
            <table className="tbl">
              <thead><tr><th>Space</th><th>Date</th><th>Reactions</th><th>Share of room</th><th>Emojis</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.space!.id}>
                    <td><Link className="hover:underline font-semibold" href={`/dashboard/spaces/${h.space!.id}`}>{h.space!.title || `Space ${h.space!.space_id}`}</Link></td>
                    <td className="muted whitespace-nowrap"><LocalTime t={h.space!.started_at} fmt="date" /></td>
                    <td className="font-bold">{fmtNum(h.n)}</td>
                    <td className="muted">{h.space!.total_reactions ? `${Math.max(1, pctOf(h.n, h.space!.total_reactions) ?? 0)}%` : "—"}</td>
                    <td>
                      <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                        {[...h.e].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([e, c]) => (
                          <span key={e} className="whitespace-nowrap"><span className="emoji">{e}</span><span className="text-xs muted ml-0.5">{fmtNum(c)}</span></span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}

      <SupporterNotes handle={handle} />
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="card">
      <div className="label">{label}</div>
      <div className="stat">{value}</div>
      {sub && <div className="text-xs muted mt-1">{sub}</div>}
    </div>
  );
}
