import Link from "next/link";
import { PersonLink } from "@/components/PersonLink";
import { fmtNum } from "@/lib/format";
import { loadSponsor, loadSponsorTags, parseSponsorQuery } from "@/lib/sponsor";
import { PeakTimeline } from "@/components/PeakTimeline";
import { LocalTime } from "@/components/LocalTime";
import { SponsorControls } from "./SponsorControls";
import { PrintButton, SponsorBlurb } from "./SponsorActions";
import { lockedFor } from "@/components/billing/Gate";

export const metadata = { title: "Sponsor report — Tapped In" };

export default async function Sponsors({ searchParams }: PageProps<"/dashboard/sponsors">) {
  const locked = await lockedFor("sponsors");
  if (locked) return locked;
  const q = parseSponsorQuery(await searchParams);
  const [{ spaces, ids, report, seen, truncated }, dbTags] = await Promise.all([loadSponsor(q), loadSponsorTags()]);
  const byId = new Map(spaces.map((s) => [s.id, s]));
  const covered = ids.map((id) => byId.get(id)!).filter(Boolean);
  const listeners = covered.reduce((a, s) => a + (s.peak_listeners || 0), 0);
  const brand = q.brand || "Sponsor";
  const qs = new URLSearchParams({ brand, emoji: q.emoji ?? "", spaces: q.all ? "all" : ids.join(",") }).toString();
  const per = report && report.bucketSecs >= 120 ? `${Math.round(report.bucketSecs / 60)} minutes` : "minute";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Sponsor report</h1>
          <p className="muted mt-1 max-w-2xl">
            Give a sponsor their own emoji (&ldquo;drop a 💜 for Acme&rdquo;), then show them exactly how the room answered: how many
            people, how often, when it peaked, and who their biggest supporters were.
          </p>
        </div>
      </div>

      {!spaces.length ? (
        <div className="card muted">Track a Space with the extension first — reports build from its reactions.</div>
      ) : (
        <SponsorControls
          spaces={spaces}
          selected={ids}
          brand={q.brand}
          emoji={q.emoji}
          seen={seen}
          all={q.all}
          dbTags={dbTags}
        />
      )}

      {report && q.emoji && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="label">Report</div>
              <h2 className="text-2xl font-black tracking-tight">
                {brand} <span className="muted font-bold">×</span> <span className="emoji">{q.emoji}</span>
              </h2>
              <p className="text-sm muted mt-0.5">
                {covered.length === 1 ? (
                  <Link className="hover:underline" href={`/dashboard/spaces/${covered[0].id}`}>{covered[0].title || `Space ${covered[0].space_id}`}</Link>
                ) : (
                  <>{covered.length} Spaces</>
                )}
                {covered.length > 0 && (
                  <>
                    {" "}· <LocalTime t={covered[covered.length - 1].started_at} fmt="date" />
                    {covered.length > 1 && <> – <LocalTime t={covered[0].started_at} fmt="date" /></>}
                  </>
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 no-print">
              <a className="btn" href={`/api/export/sponsor?${qs}&format=supporters`}>Export supporters CSV</a>
              <a className="btn" href={`/api/export/sponsor?${qs}&format=log`}>Export full log</a>
              <PrintButton />
            </div>
          </div>

          {report.total === 0 ? (
            <div className="card muted">
              Nobody sent <span className="emoji">{q.emoji}</span> in {covered.length === 1 ? "this Space" : "these Spaces"} yet.
            </div>
          ) : (
            <>
              <section className="grid gap-3 grid-cols-2 lg:grid-cols-4">
                <Tile label={`${q.emoji} reactions`} value={fmtNum(report.total)} sub={report.shareOfReactions != null ? `${report.shareOfReactions}% of all ${fmtNum(report.allReactions)} reactions` : undefined} emoji />
                <Tile label="Supporters" value={fmtNum(report.supporters)} sub={report.shareOfReactors != null ? `${report.shareOfReactors}% of ${fmtNum(report.allReactors)} people who reacted` : undefined} />
                <Tile label="Per supporter" value={report.perSupporter != null ? String(report.perSupporter) : "—"} sub="average sends each" />
                <Tile
                  label="Peak"
                  value={report.peak ? `${fmtNum(report.peak.n)}/${report.bucketSecs >= 120 ? `${Math.round(report.bucketSecs / 60)}m` : "min"}` : "—"}
                  sub={report.peak ? undefined : undefined}
                  subNode={report.peak ? <>at <LocalTime t={report.peak.t} fmt={covered.length > 1 ? "datetime" : "time"} /></> : undefined}
                />
                <Tile label="Peak listeners" value={fmtNum(listeners)} sub={covered.length > 1 ? "added across these Spaces" : "in the room at its busiest"} />
                <Tile label="First seen" value="" subNode={<span className="text-lg font-extrabold" style={{ color: "var(--text)" }}><LocalTime t={report.first} fmt={covered.length > 1 ? "datetime" : "time"} /></span>} />
                <Tile label="Last seen" value="" subNode={<span className="text-lg font-extrabold" style={{ color: "var(--text)" }}><LocalTime t={report.last} fmt={covered.length > 1 ? "datetime" : "time"} /></span>} />
                <Tile label="Spaces" value={fmtNum(report.bySpace.filter((s) => s.total > 0).length)} sub={`with ${q.emoji} out of ${covered.length}`} />
              </section>

              <SponsorBlurb
                brand={brand}
                emoji={q.emoji}
                total={report.total}
                supporters={report.supporters}
                shareOfReactors={report.shareOfReactors}
                peak={report.peak}
                spaces={covered.length}
                listeners={listeners}
                per={per}
              />

              {covered.length === 1 ? (
                <PeakTimeline
                  title={`When ${q.emoji} landed`}
                  buckets={report.timeline}
                  bucketSecs={report.bucketSecs}
                  peaks={report.peak ? [{ t: report.peak.t, n: report.peak.n, lift: null, rank: 1 }] : []}
                />
              ) : (
                <section className="card space-y-2">
                  <div className="font-bold">By Space</div>
                  {(() => {
                    const max = Math.max(1, ...report.bySpace.map((s) => s.total));
                    return [...report.bySpace]
                      .map((s) => ({ ...s, sp: byId.get(s.space) }))
                      .sort((a, b) => +new Date(b.sp?.started_at ?? 0) - +new Date(a.sp?.started_at ?? 0))
                      .map((s) => (
                        <div key={s.space} className="grid grid-cols-[minmax(0,1fr)_120px_70px_80px] sm:grid-cols-[minmax(0,1fr)_200px_80px_110px] items-center gap-3 text-sm">
                          <Link className="truncate hover:underline" href={`/dashboard/spaces/${s.space}`}>
                            {s.sp?.title || `Space ${s.sp?.space_id}`} <span className="muted text-xs"><LocalTime t={s.sp?.started_at} fmt="date" /></span>
                          </Link>
                          <div className="h-2.5 rounded-full overflow-hidden" style={{ background: "var(--panel-2)" }}>
                            <div className="h-full rounded-full" style={{ width: `${Math.max(s.total ? 3 : 0, (s.total / max) * 100)}%`, background: "var(--accent)" }} />
                          </div>
                          <span className="font-bold tabular-nums text-right">{fmtNum(s.total)}</span>
                          <span className="muted text-xs text-right">{fmtNum(s.supporters)} of {fmtNum(s.reactors)} people</span>
                        </div>
                      ));
                  })()}
                </section>
              )}

              <section className="card p-0 overflow-x-auto">
                <div className="px-4 pt-4 pb-2 font-bold">Top supporters</div>
                <table className="tbl">
                  <thead><tr><th>#</th><th>Account</th><th>{q.emoji} sent</th>{covered.length > 1 && <th>Spaces</th>}</tr></thead>
                  <tbody>
                    {report.top.slice(0, 25).map((u, i) => (
                      <tr key={u.user}>
                        <td className="muted">{i + 1}</td>
                        <td>
                          <PersonLink user={u.user} name={u.name} />
                        </td>
                        <td className="font-bold">{fmtNum(u.n)}</td>
                        {covered.length > 1 && <td>{u.spaces}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {report.top.length > 25 && <p className="px-4 py-3 text-xs muted">Showing 25 of {fmtNum(report.supporters)}. The CSV has everyone.</p>}
              </section>
            </>
          )}
          {truncated && <p className="text-xs muted">Very large history: this report uses the first 150,000 reactions in the chosen Spaces.</p>}
          <p className="text-xs muted">
            Counts are reactions X showed in the Space. Silent listeners can&apos;t be counted individually; peak listeners come from X&apos;s room count.
          </p>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, sub, subNode, emoji }: { label: string; value: string; sub?: string; subNode?: React.ReactNode; emoji?: boolean }) {
  return (
    <div className="card">
      <div className={`label ${emoji ? "normal-case" : ""}`}>{label}</div>
      {value && <div className="text-2xl font-extrabold tabular-nums mt-0.5">{value}</div>}
      {(sub || subNode) && <div className="text-xs muted mt-0.5">{subNode ?? sub}</div>}
    </div>
  );
}
