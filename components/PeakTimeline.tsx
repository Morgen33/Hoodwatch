"use client";
import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

export type TBucket = {
  t: number;
  n: number;
  unique?: number;
  emojis?: { emoji: string; n: number }[];
  people?: { user: string; name: string | null; n: number }[];
};
export type TPeak = { t: number; n: number; lift: number | null; rank: number };
type Pt = { t: number; n: number };

// Same palette as the original timeline, validated on the dark surface.
const REACTIONS = "#6f9a1c";
const ACTIVE = "#c6ff3d";
const LISTENERS = "#5f86e6";
const H = 140;
const PAD = { l: 36, r: 12, t: 22, b: 22 };
const nf = new Intl.NumberFormat("en-US");
const clock = (t: number) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/**
 * Reactions over time with the biggest moments called out. Click a bar or a numbered peak to see
 * what drove it: emojis, the people, and how many were listening.
 */
export function PeakTimeline({
  buckets,
  occupancy = [],
  bucketSecs,
  peaks = [],
  title = "Peak moments",
  profileBase,
  emptyText = "The timeline fills in once reactions start coming in.",
  details = true,
}: {
  buckets: TBucket[];
  occupancy?: Pt[];
  bucketSecs: number;
  peaks?: TPeak[];
  title?: string;
  /** e.g. "/dashboard/supporters/" — links people to their profile instead of X */
  profileBase?: string;
  emptyText?: string;
  /** false when only counts are known (public pages): hides the emoji and people breakdown */
  details?: boolean;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  const [hover, setHover] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(peaks[0]?.t ?? null);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const step = bucketSecs * 1000;
  const data = useMemo(() => {
    const all = [...buckets.map((b) => b.t), ...occupancy.map((o) => o.t)];
    if (!all.length) return null;
    const t0 = Math.min(...all);
    const t1 = Math.max(...all, t0 + step) + step;
    return { t0, t1, maxR: Math.max(1, ...buckets.map((b) => b.n)), maxL: Math.max(1, ...occupancy.map((o) => o.n)) };
  }, [buckets, occupancy, step]);

  if (!data) return <div className="card muted text-sm">{emptyText}</div>;

  const iw = w - PAD.l - PAD.r;
  const x = (t: number) => PAD.l + ((t - data.t0) / (data.t1 - data.t0)) * iw;
  const barW = Math.max(1, (step / (data.t1 - data.t0)) * iw - 2);
  const yR = (n: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - n / data.maxR);
  const yL = (n: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - n / data.maxL);
  const ticks = Array.from({ length: 5 }, (_, i) => data.t0 + ((data.t1 - data.t0) * i) / 4);
  const at = (t: number | null) => (t == null ? null : buckets.find((b) => t >= b.t && t < b.t + step) ?? null);
  const listenersAt = (t: number) =>
    occupancy.length ? occupancy.reduce((best, o) => (Math.abs(o.t - t) < Math.abs(best.t - t) ? o : best), occupancy[0]) : null;
  const hb = at(hover);
  const sb = at(sel);
  const peakOf = (t: number) => peaks.find((p) => p.t === t);

  function tFromEvent(e: React.MouseEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (px < PAD.l || px > w - PAD.r) return null;
    return data!.t0 + ((px - PAD.l) / iw) * (data!.t1 - data!.t0);
  }

  const axis = (max: number) => (
    <>
      {[0, 0.5, 1].map((f) => {
        const y = PAD.t + (H - PAD.t - PAD.b) * (1 - f);
        return (
          <g key={f}>
            <line x1={PAD.l} x2={w - PAD.r} y1={y} y2={y} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.l - 6} y={y + 4} textAnchor="end" fontSize={10} fill="var(--muted)">{Math.round(max * f)}</text>
          </g>
        );
      })}
      {ticks.map((t) => (
        <text key={t} x={x(t)} y={H - 6} textAnchor="middle" fontSize={10} fill="var(--muted)">{clock(t)}</text>
      ))}
    </>
  );
  const crosshair = hover != null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} stroke="var(--muted)" strokeDasharray="3 3" />;
  const per = bucketSecs >= 120 ? `${Math.round(bucketSecs / 60)} min` : "minute";
  const person = (p: { user: string; name: string | null; n: number }) => {
    const label = (
      <>
        <span className="font-semibold">{p.name || p.user}</span> <span className="muted">@{p.user}</span>
      </>
    );
    return profileBase ? (
      <Link className="hover:underline truncate" href={profileBase + encodeURIComponent(p.user)}>{label}</Link>
    ) : (
      <a className="hover:underline truncate" href={`https://x.com/${p.user}`} target="_blank" rel="noreferrer">{label}</a>
    );
  };

  return (
    <div className="card" ref={wrap}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="font-bold">{title}</div>
        <div className="text-sm muted min-h-5">
          {hover != null ? (
            <>
              {clock(hover)} · <b style={{ color: "var(--text)" }}>{hb?.n ?? 0}</b> reactions
              {listenersAt(hover) && <> · <b style={{ color: "var(--text)" }}>{nf.format(listenersAt(hover)!.n)}</b> listening</>}
            </>
          ) : (
            <span>Click a bar or a numbered peak</span>
          )}
        </div>
      </div>

      <div className="mt-3 text-xs muted">Reactions per {per}</div>
      <svg
        width={w}
        height={H}
        className="block cursor-pointer select-none"
        onPointerMove={(e) => setHover(tFromEvent(e))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          const t = tFromEvent(e);
          const b = at(t);
          if (b && b.n > 0) setSel(b.t);
        }}
        role="img"
        aria-label="Reactions over time with peak moments"
      >
        {axis(data.maxR)}
        {buckets.map((b) => {
          const y = yR(b.n);
          const h = H - PAD.b - y;
          if (h <= 0) return null;
          const r = Math.min(4, h, barW / 2);
          const isSel = sb?.t === b.t;
          return (
            <path
              key={b.t}
              fill={isSel ? ACTIVE : REACTIONS}
              opacity={hb && hb.t !== b.t && !isSel ? 0.55 : 1}
              d={`M${x(b.t) + 1},${H - PAD.b} v${-(h - r)} q0,-${r} ${r},-${r} h${Math.max(0, barW - 2 * r)} q${r},0 ${r},${r} v${h - r} z`}
            />
          );
        })}
        {peaks.map((p) => {
          const cx = x(p.t) + 1 + barW / 2;
          const cy = Math.max(10, yR(p.n) - 10);
          return (
            <g key={p.t} onClick={(e) => { e.stopPropagation(); setSel(p.t); }} className="cursor-pointer">
              <circle cx={cx} cy={cy} r={8} fill={sel === p.t ? ACTIVE : "var(--panel-2)"} stroke={ACTIVE} strokeWidth={1.5} />
              <text x={cx} y={cy + 3.5} textAnchor="middle" fontSize={10} fontWeight={800} fill={sel === p.t ? "var(--accent-ink)" : ACTIVE}>{p.rank}</text>
            </g>
          );
        })}
        {crosshair}
      </svg>

      {occupancy.length > 0 && (
        <>
          <div className="mt-4 text-xs muted">Listeners</div>
          <svg width={w} height={H} className="block" onPointerMove={(e) => setHover(tFromEvent(e))} onPointerLeave={() => setHover(null)} role="img" aria-label="Listeners over time">
            {axis(data.maxL)}
            <polyline fill="none" stroke={LISTENERS} strokeWidth={2} strokeLinejoin="round" points={occupancy.map((o) => `${x(o.t)},${yL(o.n)}`).join(" ")} />
            {crosshair}
          </svg>
        </>
      )}

      {peaks.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {peaks.map((p) => (
            <button
              key={p.t}
              className={`btn ${sel === p.t ? "btn-primary" : ""} py-1.5 px-3 text-sm`}
              onClick={() => setSel(p.t)}
            >
              <span className="font-black">{p.rank}</span> {clock(p.t)} · {nf.format(p.n)}/{bucketSecs >= 120 ? `${Math.round(bucketSecs / 60)}m` : "min"}
              {p.lift != null && p.lift >= 1.5 && <span className="opacity-70">· {p.lift}× usual</span>}
            </button>
          ))}
        </div>
      )}

      {sb && sb.n > 0 && (
        <div className={`mt-4 rounded-xl p-4 grid gap-4 ${details ? "sm:grid-cols-[180px_1fr_1fr]" : ""}`} style={{ background: "var(--panel-2)" }}>
          <div>
            <div className="label">{peakOf(sb.t) ? `Peak ${peakOf(sb.t)!.rank}` : "Moment"}</div>
            <div className="text-2xl font-black mt-0.5">{clock(sb.t)}</div>
            <div className="text-sm muted">to {clock(sb.t + step)}</div>
            <div className="mt-2 text-sm">
              <b>{nf.format(sb.n)}</b> reactions{details && sb.unique != null && <> from <b>{nf.format(sb.unique)}</b> {sb.unique === 1 ? "person" : "people"}</>}
            </div>
            {peakOf(sb.t)?.lift != null && <div className="text-sm muted">{peakOf(sb.t)!.lift}× a typical {per}</div>}
            {listenersAt(sb.t) && <div className="text-sm muted">{nf.format(listenersAt(sb.t)!.n)} listening</div>}
          </div>
          {details && <div>
            <div className="label mb-1">What they sent</div>
            {sb.emojis?.length ? (
              <div className="space-y-1">
                {sb.emojis.map((e) => (
                  <div key={e.emoji} className="flex items-center gap-2 text-sm">
                    <span className="emoji text-lg w-6 text-center">{e.emoji}</span>
                    <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: "var(--panel)" }}>
                      <div className="h-full rounded-full" style={{ width: `${Math.max(4, (e.n / sb.n) * 100)}%`, background: "var(--accent)" }} />
                    </div>
                    <span className="tabular-nums w-8 text-right">{e.n}</span>
                  </div>
                ))}
              </div>
            ) : <div className="text-sm muted">—</div>}
          </div>}
          {details && <div className="min-w-0">
            <div className="label mb-1">Who drove it</div>
            {sb.people?.length ? (
              <ol className="space-y-1 text-sm">
                {sb.people.map((p) => (
                  <li key={p.user} className="flex items-baseline gap-2 min-w-0">
                    {person(p)}
                    <span className="ml-auto tabular-nums font-bold">{p.n}</span>
                  </li>
                ))}
              </ol>
            ) : <div className="text-sm muted">Names not available</div>}
          </div>}
        </div>
      )}

      <details className="mt-3 text-sm">
        <summary className="muted cursor-pointer">Show as table</summary>
        <table className="tbl mt-2">
          <thead><tr><th>Time</th><th>Reactions</th>{details && <><th>People</th><th>Top emoji</th></>}</tr></thead>
          <tbody>
            {buckets.filter((b) => b.n > 0).map((b) => (
              <tr key={b.t}>
                <td>{clock(b.t)}</td>
                <td>{b.n}</td>
                {details && <>
                  <td>{b.unique ?? "—"}</td>
                  <td><span className="emoji">{b.emojis?.[0]?.emoji ?? ""}</span></td>
                </>}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
