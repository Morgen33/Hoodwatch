import Link from "next/link";
import { profileHref } from "@/components/PersonLink";
import { CopyButton } from "@/components/CopyButton";
import { LocalTime } from "@/components/LocalTime";
import { fmtNum } from "@/lib/format";
import type { Overlap, SpaceLite } from "@/lib/stats";
import { SpaceChip } from "./SpaceChip";
import { cleanTitle, fullTitle } from "./labels";

type Summary = { union: number; inAll: string[]; onlyOne: Map<string, number> };

const people = (n: number) => `${fmtNum(n)} ${n === 1 ? "person" : "people"}`;

function Stat({ label, value, note, children }: { label: string; value: string; note: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl p-4" style={{ background: "var(--panel-2)" }}>
      <div className="label">{label}</div>
      <div className="mt-1 text-3xl font-extrabold tabular-nums">{value}</div>
      <div className="mt-0.5 text-xs muted">{note}</div>
      {children}
    </div>
  );
}

export function AudienceOverlap({
  spaces,
  sizes,
  matrix,
  summary,
}: {
  spaces: SpaceLite[];
  /** Number of named reactors per Space, same order as `spaces`. */
  sizes: number[];
  matrix: Overlap[];
  summary: Summary;
}) {
  const n = spaces.length;
  const pair = (a: string, b: string) => matrix.find((m) => m.a === a && m.b === b)!;
  const onlyOneTotal = [...summary.onlyOne.values()].reduce((a, b) => a + b, 0);
  const pairs = spaces.flatMap((a, i) => spaces.slice(i + 1).map((b, k) => ({ a, b, i, j: i + 1 + k })));
  const heat = (pct: number) => `color-mix(in srgb, var(--accent) ${Math.round(8 + (pct / 100) * 52)}%, var(--panel))`;

  return (
    <section className="card space-y-5">
      <div>
        <div className="font-bold">Audience overlap</div>
        <p className="text-sm muted">How many of the same people reacted in more than one of these Spaces.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Different people" value={fmtNum(summary.union)} note={n === 2 ? "reacted in either Space" : `reacted in at least one of the ${n}`} />
        <Stat label={n === 2 ? "In both" : `In all ${n}`} value={fmtNum(summary.inAll.length)} note={n === 2 ? "came to both Spaces" : `came to every one of the ${n}`} />
        <Stat label="Only in one Space" value={fmtNum(onlyOneTotal)} note="never reacted in the others">
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {spaces.map((s, i) => (
              <span key={s.id} className="inline-flex items-center gap-1.5" title={fullTitle(s)}>
                <SpaceChip i={i} size="sm" />
                <b className="tabular-nums">{fmtNum(summary.onlyOne.get(s.id) ?? 0)}</b>
              </span>
            ))}
          </div>
        </Stat>
      </div>

      {n <= 3 ? (
        <div className="space-y-2">
          <div className="label">Space by Space</div>
          {pairs.map(({ a, b, i, j }) => {
            const o = pair(a.id, b.id);
            return (
              <div key={`${a.id}-${b.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl p-3" style={{ background: "var(--panel-2)" }}>
                <div className="flex items-center gap-1.5">
                  <SpaceChip i={i} title={fullTitle(a)} />
                  <span className="muted">&amp;</span>
                  <SpaceChip i={j} title={fullTitle(b)} />
                </div>
                <div className="min-w-0 flex-1">
                  {o.shared === 0 ? (
                    <div className="text-sm muted">No one was in both</div>
                  ) : (
                    <>
                      <div className="text-sm"><b className="tabular-nums">{people(o.shared)}</b> {o.shared === 1 ? "was" : "were"} in both</div>
                      <div className="text-xs muted">
                        {o.ofA}% of {String.fromCharCode(65 + i)}&apos;s {people(sizes[i])} · {o.ofB}% of {String.fromCharCode(65 + j)}&apos;s {people(sizes[j])}
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="label">Who showed up where</div>
          <p className="text-xs muted">Read across a row: of the people in that Space, how many also reacted in the Space at the top of the column.</p>
          <div className="overflow-x-auto">
            <table className="w-full border-separate text-sm" style={{ borderSpacing: 4 }}>
              <thead>
                <tr>
                  <th></th>
                  {spaces.map((s, i) => (
                    <th key={s.id} className="px-1 pb-1 text-center"><SpaceChip i={i} title={fullTitle(s)} /></th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {spaces.map((a, i) => (
                  <tr key={a.id}>
                    <th className="pr-2 text-left"><SpaceChip i={i} title={fullTitle(a)} /></th>
                    {spaces.map((b) => {
                      if (a.id === b.id)
                        return (
                          <td key={b.id} className="min-w-[84px] rounded-lg px-2 py-2 text-center" style={{ background: "var(--panel)", border: "1px dashed var(--line)" }}>
                            <div className="font-extrabold tabular-nums">{fmtNum(sizes[i])}</div>
                            <div className="text-[11px] muted">total</div>
                          </td>
                        );
                      const o = pair(a.id, b.id);
                      const pct = o.ofA ?? 0;
                      return (
                        <td key={b.id} className="min-w-[84px] rounded-lg px-2 py-2 text-center" style={{ background: heat(pct) }} title={`${people(o.shared)} in both ${cleanTitle(a)} and ${cleanTitle(b)}`}>
                          <div className="font-extrabold tabular-nums">{fmtNum(o.shared)}</div>
                          <div className="text-[11px]" style={{ color: "var(--text)", opacity: 0.7 }}>{o.ofA == null ? "—" : `${pct}%`}</div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-1.5 pt-1 text-xs sm:grid-cols-2">
            {spaces.map((s, i) => (
              <div key={s.id} className="flex min-w-0 items-center gap-2" title={fullTitle(s)}>
                <SpaceChip i={i} size="sm" />
                <span className="truncate">{cleanTitle(s, 40)}</span>
                <span className="shrink-0 muted"><LocalTime t={s.started_at} fmt="date" /></span>
              </div>
            ))}
          </div>
        </div>
      )}

      {summary.inAll.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="label">{n === 2 ? "Showed up to both" : `Showed up to all ${n}`}</div>
            <span className="ml-auto"><CopyButton text={summary.inAll.map((u) => "@" + u).join(" ")} label="Copy @handles" /></span>
          </div>
          <div className="flex flex-wrap gap-1.5 text-sm">
            {summary.inAll.slice(0, 60).map((u) => (
              <Link key={u} className="rounded-full px-2.5 py-1 hover:opacity-80" style={{ background: "var(--panel-2)" }} href={profileHref(u)}>@{u}</Link>
            ))}
            {summary.inAll.length > 60 && <span className="muted self-center text-sm">+{summary.inAll.length - 60} more</span>}
          </div>
        </div>
      )}
    </section>
  );
}
