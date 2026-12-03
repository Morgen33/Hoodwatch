import Link from "next/link";
import { getUser } from "@/lib/supabase/server";
import { fmtNum } from "@/lib/format";
import { audienceBySpace, cohorts, fetchReactions, people, pctOf, type Person, type SpaceLite } from "@/lib/stats";
import { LocalTime } from "@/components/LocalTime";
import { CopyButton } from "@/components/CopyButton";
import { PersonLink } from "@/components/PersonLink";
import { lockedFor } from "@/components/billing/Gate";

export const metadata = { title: "Community — Tapped In" };

const NEW = "#5f86e6";
const BACK = "#c6ff3d";

export default async function Community() {
  const locked = await lockedFor("community");
  if (locked) return locked;
  const { supabase } = await getUser();
  const { data } = await supabase.from("spaces").select("id, space_id, title, started_at").order("started_at", { ascending: false }).limit(200);
  const spaces = ((data ?? []) as SpaceLite[]).slice().reverse(); // oldest → newest
  const { rows, truncated } = spaces.length ? await fetchReactions(supabase, { spaces: spaces.map((s) => s.id) }) : { rows: [], truncated: false };
  const aud = audienceBySpace(rows);
  const active = spaces.filter((s) => (aud.get(s.id)?.size ?? 0) > 0);
  const co = cohorts(active, aud, 4);
  const ppl = people(active, rows);
  const n = active.length;
  const regularMin = Math.max(3, Math.ceil(n * 0.5));
  const core = ppl.filter((p) => n >= 3 && p.spaces >= regularMin).sort((a, b) => b.spaces - a.spaces || b.reactions - a.reactions);
  const streak = ppl.filter((p) => p.streak >= 3).sort((a, b) => b.streak - a.streak || b.reactions - a.reactions);
  const lapsed = ppl.filter((p) => p.spaces >= 3 && p.gap >= 3).sort((a, b) => b.spaces - a.spaces || a.gap - b.gap);
  const fresh = n ? ppl.filter((p) => p.spaces === 1 && p.gap === 0).sort((a, b) => b.reactions - a.reactions) : [];
  const returners = ppl.filter((p) => p.spaces >= 2).length;
  const last = co[co.length - 1];
  const avgSpaces = ppl.length ? Math.round((ppl.reduce((a, p) => a + p.spaces, 0) / ppl.length) * 10) / 10 : null;
  const recent = co.slice(-12);
  const bars = co.slice(-20);
  const maxBar = Math.max(1, ...bars.map((c) => c.reactors));

  if (!n) {
    return (
      <div className="space-y-6">
        <Header />
        <div className="card muted">Once people react across a couple of Spaces, retention and your regulars show up here.</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Header />

      <section className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Tile label="People" value={fmtNum(ppl.length)} sub={`reacted across ${fmtNum(n)} Spaces`} />
        <Tile label="Came back" value={`${pctOf(returners, ppl.length) ?? 0}%`} sub={`${fmtNum(returners)} reacted in 2+ Spaces`} />
        <Tile label="Last Space" value={last ? `${pctOf(last.returning, last.reactors) ?? 0}%` : "—"} sub={last ? `returning · ${fmtNum(last.newcomers)} new faces` : undefined} />
        <Tile label="Avg Spaces / person" value={avgSpaces != null ? String(avgSpaces) : "—"} sub={`regulars: ${fmtNum(core.length)} at ${regularMin}+`} />
      </section>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="font-bold">New vs returning</div>
          <span className="inline-flex items-center gap-1.5 text-xs muted"><i className="inline-block w-3 h-3 rounded-sm" style={{ background: BACK }} /> came back</span>
          <span className="inline-flex items-center gap-1.5 text-xs muted"><i className="inline-block w-3 h-3 rounded-sm" style={{ background: NEW }} /> first time</span>
          <span className="ml-auto text-xs muted">last {bars.length} Spaces</span>
        </div>
        <div className="flex items-end gap-1.5 h-44">
          {bars.map((c) => (
            <Link
              key={c.space.id}
              href={`/dashboard/spaces/${c.space.id}`}
              className="flex-1 min-w-0 flex flex-col justify-end h-full group"
              title={`${c.space.title || "Space"}: ${c.returning} came back, ${c.newcomers} new`}
            >
              <div className="text-[10px] text-center muted opacity-0 group-hover:opacity-100 tabular-nums">{c.reactors}</div>
              <div className="rounded-t-md" style={{ height: `${(c.returning / maxBar) * 85}%`, background: BACK, minHeight: c.returning ? 2 : 0 }} />
              <div className="rounded-b-sm" style={{ height: `${(c.newcomers / maxBar) * 85}%`, background: NEW, minHeight: c.newcomers ? 2 : 0 }} />
            </Link>
          ))}
        </div>
        <div className="flex justify-between text-xs muted">
          <LocalTime t={bars[0]?.space.started_at} fmt="date" />
          <LocalTime t={bars[bars.length - 1]?.space.started_at} fmt="date" />
        </div>
      </section>

      <section className="card p-0 overflow-x-auto">
        <div className="px-4 pt-4 pb-1 font-bold">Retention</div>
        <p className="px-4 pb-2 text-sm muted">Of the people who reacted in a Space, how many reacted again in the next Spaces.</p>
        <table className="tbl">
          <thead>
            <tr><th>Space</th><th>People</th><th>New</th><th>Next</th><th>+2</th><th>+3</th><th>+4</th><th>Ever back</th></tr>
          </thead>
          <tbody>
            {[...recent].reverse().map((c) => (
              <tr key={c.space.id}>
                <td className="max-w-[260px]">
                  <Link className="hover:underline truncate block" href={`/dashboard/spaces/${c.space.id}`}>{c.space.title || `Space ${c.space.space_id}`}</Link>
                  <div className="text-xs muted"><LocalTime t={c.space.started_at} fmt="day" /></div>
                </td>
                <td>{fmtNum(c.reactors)}</td>
                <td className="muted">{fmtNum(c.newcomers)}</td>
                {c.later.map((v, i) => <Heat key={i} v={v} />)}
                <Heat v={c.ever} />
              </tr>
            ))}
          </tbody>
        </table>
        <p className="px-4 py-3 text-xs muted border-t" style={{ borderColor: "var(--line)" }}>
          Blank = that Space hasn&apos;t happened yet. For a full overlap grid between any Spaces, use{" "}
          <Link className="link" href={`/dashboard/compare?ids=${active.slice(-4).map((s) => s.id).join(",")}`}>Compare</Link>.
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Segment title="Core regulars" hint={`${regularMin}+ of your ${n} Spaces`} list={core} stat={(p) => `${p.spaces} Spaces`} />
        <Segment title="On a streak" hint="3+ Spaces in a row, up to the latest" list={streak} stat={(p) => `${p.streak} in a row`} />
        <Segment title="Lapsed regulars" hint="3+ Spaces, but missed the last 3+ — worth a DM" list={lapsed} stat={(p) => `missed ${p.gap}`} />
        <Segment title="New in your last Space" hint="first time reacting — welcome them" list={fresh} stat={(p) => `${p.reactions} reactions`} />
      </section>

      {truncated && <p className="text-xs muted">Very large history: these numbers use the first 150,000 reactions.</p>}
      <p className="text-xs muted">Based on people who reacted. Listeners who never reacted can&apos;t be identified from X.</p>
    </div>
  );
}

function Header() {
  return (
    <div>
      <h1 className="text-3xl font-black tracking-tight">Community</h1>
      <p className="muted mt-1">Who keeps coming back, who&apos;s new, and who you&apos;re losing.</p>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card">
      <div className="label">{label}</div>
      <div className="text-2xl font-extrabold tabular-nums mt-0.5">{value}</div>
      {sub && <div className="text-xs muted mt-0.5">{sub}</div>}
    </div>
  );
}

function Heat({ v }: { v: number | null }) {
  if (v == null) return <td className="muted">—</td>;
  return (
    <td style={{ background: `color-mix(in srgb, var(--accent) ${Math.round(Math.min(1, v / 80) * 45)}%, transparent)` }}>
      <b>{v}%</b>
    </td>
  );
}

function Segment({ title, hint, list, stat }: { title: string; hint: string; list: Person[]; stat: (p: Person) => string }) {
  return (
    <div className="card space-y-2">
      <div className="flex items-start gap-2">
        <div>
          <div className="font-bold">{title} <span className="muted font-normal">· {fmtNum(list.length)}</span></div>
          <div className="text-xs muted">{hint}</div>
        </div>
        {list.length > 0 && <span className="ml-auto"><CopyButton text={list.map((p) => "@" + p.user).join(" ")} label="Copy @handles" /></span>}
      </div>
      {!list.length ? (
        <p className="text-sm muted">Nobody yet.</p>
      ) : (
        <ol className="text-sm">
          {list.slice(0, 10).map((p) => (
            <li key={p.user} className="flex items-baseline gap-2 py-1.5 border-t min-w-0" style={{ borderColor: "var(--line)" }}>
              <PersonLink user={p.user} name={p.name} className="hover:underline truncate min-w-0" />
              {p.favorite && <span className="emoji shrink-0">{p.favorite}</span>}
              <span className="ml-auto muted text-xs shrink-0">{stat(p)}</span>
            </li>
          ))}
          {list.length > 10 && <li className="pt-1.5 text-xs muted">+{fmtNum(list.length - 10)} more — copy grabs everyone</li>}
        </ol>
      )}
    </div>
  );
}
