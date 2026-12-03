"use client";
import { useEffect, useRef, useState } from "react";
import type { LiveSlice } from "@/lib/public-space";

const nf = new Intl.NumberFormat("en-US");
const POLL_MS = 5000;

/** Live counter for a public Space: polls every few seconds and shows the pace and who's climbing. */
export function LiveTick({ slug, initial }: { slug: string; initial: LiveSlice }) {
  const [d, setD] = useState(initial);
  const [shown, setShown] = useState(initial.total);
  const [hist, setHist] = useState<{ at: number; total: number }[]>([{ at: Date.now(), total: initial.total }]);
  const [moved, setMoved] = useState<Set<string>>(new Set());
  const [ago, setAgo] = useState(0);
  const last = useRef(Date.now());
  const prevTop = useRef(initial.top.map((u) => u.username));

  useEffect(() => {
    let stop = false;
    async function poll() {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch(`/api/public/${slug}`, { cache: "no-store" });
        if (!r.ok) return;
        const j = (await r.json()) as LiveSlice & { found: boolean };
        if (stop || !j.found) return;
        const now = Date.now();
        last.current = now;
        const before = prevTop.current;
        const up = new Set(j.top.filter((u, i) => before.indexOf(u.username) === -1 || before.indexOf(u.username) > i).map((u) => u.username));
        prevTop.current = j.top.map((u) => u.username);
        setMoved(up);
        setHist((h) => [...h, { at: now, total: j.total }].filter((x) => now - x.at <= 10 * 60_000));
        setD(j);
      } catch {}
    }
    const t = setInterval(poll, POLL_MS);
    const a = setInterval(() => setAgo(Math.round((Date.now() - last.current) / 1000)), 1000);
    return () => {
      stop = true;
      clearInterval(t);
      clearInterval(a);
    };
  }, [slug]);

  // roll the counter up to the new total
  useEffect(() => {
    if (shown === d.total) return;
    const from = shown;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 800);
      setShown(Math.round(from + (d.total - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.total]);

  const now = hist[hist.length - 1]?.at ?? Date.now();
  const minuteAgo = [...hist].reverse().find((x) => now - x.at >= 55_000) ?? hist[0];
  const span = Math.max(1, (now - minuteAgo.at) / 60_000);
  const pace = hist.length > 1 ? Math.max(0, Math.round((d.total - minuteAgo.total) / span)) : null;
  // reactions per poll, for the little bars
  const deltas = hist.slice(1).map((x, i) => Math.max(0, x.total - hist[i].total)).slice(-36);
  const maxD = Math.max(1, ...deltas);

  if (!d.live) return null;
  return (
    <section className="card space-y-3" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2">
        <span className="relative inline-flex w-2.5 h-2.5">
          <span className="absolute inset-0 rounded-full animate-ping" style={{ background: "var(--accent)", opacity: 0.6 }} />
          <span className="relative w-2.5 h-2.5 rounded-full" style={{ background: "var(--accent)" }} />
        </span>
        <div className="font-bold">Live</div>
        <span className="text-xs muted ml-auto">updated {ago < 3 ? "just now" : `${ago}s ago`}</span>
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <div className="text-5xl font-black tabular-nums leading-none">{nf.format(shown)}</div>
          <div className="text-sm muted mt-1">reactions from {nf.format(d.unique)} people</div>
        </div>
        <div>
          <div className="text-2xl font-black tabular-nums" style={{ color: "var(--accent)" }}>{pace == null ? "…" : nf.format(pace)}</div>
          <div className="text-sm muted">per minute right now</div>
        </div>
        <div className="flex items-end gap-0.5 h-10 ml-auto" aria-hidden>
          {deltas.map((v, i) => (
            <div key={i} className="w-1.5 rounded-sm" style={{ height: `${Math.max(6, (v / maxD) * 100)}%`, background: v ? "var(--accent)" : "var(--line)", opacity: 0.4 + 0.6 * (i / Math.max(1, deltas.length - 1)) }} />
          ))}
        </div>
      </div>
      {d.top.length > 0 && (
        <div className="flex flex-wrap gap-1.5 text-sm">
          {d.top.slice(0, 5).map((u, i) => (
            <span key={u.username} className="rounded-full px-2.5 py-1 transition-colors" style={{ background: moved.has(u.username) ? "color-mix(in srgb, var(--accent) 22%, var(--panel-2))" : "var(--panel-2)" }}>
              <span className="muted">#{i + 1}</span> @{u.username} <b className="tabular-nums">{nf.format(u.total)}</b>
              {moved.has(u.username) && <span style={{ color: "var(--accent)" }}> ▲</span>}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
