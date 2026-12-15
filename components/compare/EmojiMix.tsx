import { fmtNum } from "@/lib/format";
import { baseEmoji, SPACE_REACTIONS } from "@/lib/emoji";
import { LocalTime } from "@/components/LocalTime";
import { SpaceChip } from "./SpaceChip";
import { cleanTitle, fullTitle } from "./labels";

// One fixed color per official X reaction, so 💜 is the same purple in every row.
const COLOR: Record<string, string> = {
  "😂": "#f4c542",
  "😲": "#ff9f43",
  "😢": "#5fa8f5",
  "💜": "#a78bfa",
  "💯": "#ff6b7a",
  "👏": "#3ec7b4",
  "✊": "#f2a39a",
  "👍": "#7bd88f",
  "👎": "#9aa0b4",
  "👋": "#e45bd0",
  "💚": "#22c55e",
  "❤️": "#ef4444",
  "🧡": "#fb923c",
  "💛": "#fde047",
  "💙": "#3b82f6",
  "🤎": "#a16207",
  "🖤": "#52525b",
  "🩷": "#f9a8d4",
};
const OTHER = "#6b4a52";
const INK = "#1a0408";

export type MixSpace = { id: string; title: string | null; space_id: string; started_at: string; total: number; emojis: Map<string, number> };

/** Fold skin tones etc. into the base reaction; anything outside the official set becomes "other". */
function bucket(emojis: Map<string, number>) {
  const out = new Map<string, number>();
  let other = 0;
  for (const [e, n] of emojis) {
    const b = baseEmoji(e);
    if ((SPACE_REACTIONS as readonly string[]).includes(b)) out.set(b, (out.get(b) || 0) + n);
    else other += n;
  }
  return { top: [...out].sort((a, b) => b[1] - a[1]), other };
}

export function EmojiMix({ spaces }: { spaces: MixSpace[] }) {
  if (!spaces.some((s) => s.total > 0)) return null;
  return (
    <section className="card space-y-5">
      <div>
        <div className="font-bold">Emoji mix</div>
        <p className="text-sm muted">What people sent in each Space. Every bar adds up to 100%, biggest slice first. Hover a slice for the exact count.</p>
      </div>
      <div className="space-y-5">
        {spaces.map((s, i) => {
          const { top, other } = bucket(s.emojis);
          const counted = top.reduce((a, [, n]) => a + n, 0) + other;
          const pct = (n: number) => Math.round((n / counted) * 100);
          return (
            <div key={s.id} className="space-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <SpaceChip i={i} title={fullTitle(s)} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold" title={fullTitle(s)}>{cleanTitle(s, 48)}</div>
                  <div className="text-xs muted"><LocalTime t={s.started_at} fmt="day" /></div>
                </div>
                <div className="text-sm"><b className="tabular-nums">{fmtNum(s.total)}</b> <span className="muted">{s.total === 1 ? "reaction" : "reactions"}</span></div>
              </div>
              {counted === 0 ? (
                <div className="rounded-lg px-3 py-2 text-sm muted" style={{ background: "var(--panel-2)" }}>No reactions in this Space yet.</div>
              ) : (
                <>
                  <div className="flex h-10 gap-[2px] overflow-hidden rounded-lg">
                    {top.map(([e, n]) => {
                      const p = pct(n);
                      return (
                        <div
                          key={e}
                          className="flex min-w-[3px] items-center justify-center gap-1 overflow-hidden whitespace-nowrap font-bold"
                          style={{ width: `${(n / counted) * 100}%`, background: COLOR[e], color: INK }}
                          title={`${e} ${fmtNum(n)} (${p}%)`}
                        >
                          {p >= 8 && <span className="emoji text-base leading-none">{e}</span>}
                          {p >= 16 && <span className="text-xs tabular-nums">{p}%</span>}
                        </div>
                      );
                    })}
                    {other > 0 && (
                      <div className="flex min-w-[3px] items-center justify-center text-xs font-semibold" style={{ width: `${(other / counted) * 100}%`, background: OTHER, color: "var(--text)" }} title={`Other ${fmtNum(other)} (${pct(other)}%)`}>
                        {pct(other) >= 12 && "other"}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 text-sm">
                    {top.slice(0, 3).map(([e, n]) => (
                      <span key={e} className="inline-flex items-center gap-1.5 rounded-full py-1 pl-2 pr-3" style={{ background: "var(--panel-2)" }}>
                        <span className="emoji text-base leading-none">{e}</span>
                        <b className="tabular-nums">{fmtNum(n)}</b>
                        <span className="text-xs muted">{pct(n)}%</span>
                      </span>
                    ))}
                    {top.length > 3 && <span className="self-center text-xs muted">+{top.length - 3} more</span>}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
