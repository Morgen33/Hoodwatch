"use client";
import { useMemo, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import type { Giveaway } from "@/lib/types";
import { fmtTime } from "@/lib/format";
import { giveawayEmojiChoices } from "@/lib/emoji";
import { countTowardBase, drawFair, everyoneEntrants, exclusionSet, topEmojiEntrants, type GiveMode } from "@/lib/giveaway";

type BoardRow = { username: string; display_name?: string | null; emojis?: Record<string, number> };

type Mode = GiveMode | "lottery";

type SessionDraw = {
  handle: string;
  label?: string;
  mode: Mode;
  emoji?: string;
  score?: number;
  tied?: number;
  pool: number;
  seed: string;
  at: number;
};

const ROLL_FRAMES = 18;

export function GiveawayPanel({
  emojis,
  initial,
  leaderboard = [],
  hostHandle = null,
  cohosts = [],
  speakers = [],
  selfHandle = null,
}: {
  spaceId: string;
  emojis: string[];
  initial: Giveaway[];
  leaderboard?: BoardRow[];
  hostHandle?: string | null;
  cohosts?: string[];
  speakers?: string[];
  selfHandle?: string | null;
}) {
  const [mode, setMode] = useState<Mode>("all");
  const [emoji, setEmoji] = useState(emojis[0] || "👏");
  const [min, setMin] = useState(1);
  const [excludeMe, setExcludeMe] = useState(true);
  const [excludeCohosts, setExcludeCohosts] = useState(true);
  const [extra, setExtra] = useState("");
  const [rolling, setRolling] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SessionDraw | null>(null);
  const [history, setHistory] = useState<SessionDraw[]>([]);

  const choices = useMemo(() => giveawayEmojiChoices(emojis), [emojis]);

  const namedPeople = useMemo(() => {
    const out: { handle: string; label?: string; emojis: Record<string, number> }[] = [];
    const seen = new Set<string>();
    const add = (handle?: string | null, label?: string | null, emojis: Record<string, number> = {}) => {
      const h = (handle || "").replace(/^@/, "").toLowerCase();
      if (!h || seen.has(h)) return;
      seen.add(h);
      out.push({ handle: h, label: label || handle || h, emojis });
    };
    for (const r of leaderboard) add(r.username, r.display_name, r.emojis || {});
    add(hostHandle, hostHandle);
    for (const c of cohosts) add(c, c);
    for (const s of speakers) add(s, s);
    return out;
  }, [leaderboard, hostHandle, cohosts, speakers]);

  const excluded = useMemo(
    () => exclusionSet({ selfHandle, cohosts, extra, excludeMe, excludeCohosts }),
    [selfHandle, cohosts, extra, excludeMe, excludeCohosts],
  );

  function poolForMode() {
    if (mode === "all") return { pool: everyoneEntrants(namedPeople, excluded), max: 0 };
    if (mode === "top") return topEmojiEntrants(namedPeople, emoji, excluded);
    const lottery = namedPeople
      .filter((p) => !excluded.has(p.handle))
      .map((p) => ({ handle: p.handle, label: p.label, score: countTowardBase(p.emojis, emoji) }))
      .filter((p) => (p.score || 0) >= min);
    return { pool: lottery, max: 0 };
  }

  async function draw() {
    setError("");
    const { pool, max } = poolForMode();
    if (!pool.length) {
      setError(
        mode === "all"
          ? "Nobody eligible — add reactions first, or loosen the exclusions."
          : "Nobody eligible has sent that emoji yet.",
      );
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const fair = await drawFair(pool.map((p) => p.handle));
      const frames = Math.min(ROLL_FRAMES, Math.max(8, pool.length * 2));
      for (let i = 0; i < frames; i++) {
        const shown = pool[Math.floor(Math.random() * pool.length)];
        setRolling("@" + (shown.label || shown.handle));
        await sleep(70);
      }
      const winner = pool.find((p) => p.handle === fair.winner) || { handle: fair.winner };
      const row: SessionDraw = {
        handle: winner.handle,
        label: winner.label,
        mode,
        emoji: mode === "all" ? undefined : emoji,
        score: winner.score ?? (mode === "top" ? max : undefined),
        tied: mode === "top" && pool.length > 1 ? pool.length : undefined,
        pool: pool.length,
        seed: fair.seed,
        at: Date.now(),
      };
      setRolling(null);
      setResult(row);
      setHistory((h) => [row, ...h]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Draw failed");
      setRolling(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="font-bold">Giveaway</div>
      <p className="muted text-sm mb-3">
        Pick a random person from everyone we can name in this Space, or whoever sent a chosen emoji the most. Ties are broken at random. Skin-tone variants (like 👏 and 👏🏽) count as the same reaction. Silent listeners are not included — X does not share a full audience list.
      </p>

      <div className="flex flex-col gap-2 mb-3">
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="radio" name="give-mode" checked={mode === "all"} onChange={() => setMode("all")} />
          Anyone we can name in the Space
        </label>
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="radio" name="give-mode" checked={mode === "top"} onChange={() => setMode("top")} />
          Whoever sent this emoji the most
        </label>
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input type="radio" name="give-mode" checked={mode === "lottery"} onChange={() => setMode("lottery")} />
          Anyone who sent it at least N times
        </label>
      </div>

      {mode !== "all" && (
        <div className="mb-3">
          <div className="muted text-xs mb-1">X Spaces reactions</div>
          <div className="flex flex-wrap gap-1.5">
            {choices.map((e) => (
              <button
                key={e}
                type="button"
                className={`btn text-lg px-2 py-1 ${emoji === e ? "btn-primary" : ""}`}
                onClick={() => setEmoji(e)}
                aria-label={`Pick ${e}`}
              >
                <span className="emoji">{e}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === "lottery" && (
        <label className="text-sm flex items-center gap-2 mb-3">
          At least
          <input
            className="input w-16"
            type="number"
            min={1}
            value={min}
            onChange={(e) => setMin(Math.max(1, Number(e.target.value) || 1))}
          />
          times
        </label>
      )}

      <label className="flex items-center gap-2 text-sm mb-1 cursor-pointer">
        <input type="checkbox" checked={excludeMe} onChange={(e) => setExcludeMe(e.target.checked)} />
        Leave me out{selfHandle ? ` (@${selfHandle.replace(/^@/, "")})` : ""}
      </label>
      <label className="flex items-center gap-2 text-sm mb-2 cursor-pointer">
        <input type="checkbox" checked={excludeCohosts} onChange={(e) => setExcludeCohosts(e.target.checked)} />
        Leave out co-hosts
      </label>
      <label className="text-sm block mb-3">
        <span className="muted">Also leave out</span>
        <input
          className="input mt-1 w-full"
          placeholder="@alice @bob"
          value={extra}
          onChange={(e) => setExtra(e.target.value)}
        />
      </label>

      <div className="flex gap-2 mb-3">
        <button className="btn btn-primary" onClick={draw} disabled={busy}>
          {busy ? "Drawing…" : result ? "Reroll" : "Draw a winner"}
        </button>
      </div>

      {error && <p className="text-sm mb-2" style={{ color: "var(--hot)" }}>{error}</p>}

      {(rolling || result) && (
        <div className="rounded-xl p-4 mb-3 text-center" style={{ background: "var(--panel-2)" }}>
          {rolling ? (
            <>
              <div className="label">Rolling…</div>
              <div className="text-2xl font-black mt-1" style={{ color: "var(--muted)" }}>{rolling}</div>
            </>
          ) : result ? (
            <>
              <div className="label">Winner</div>
              <div className="text-2xl font-black mt-1 mb-2" style={{ color: "var(--accent)" }}>@{result.handle}</div>
              {result.mode === "top" && result.emoji && (
                <p className="muted text-sm mb-2">
                  <span className="emoji">{result.emoji}</span> × {result.score}
                  {result.tied && result.tied > 1 ? ` · tied with ${result.tied - 1} other${result.tied - 1 === 1 ? "" : "s"}` : ""}
                </p>
              )}
              <CopyButton text={`@${result.handle}`} label="Copy @handle" />
              <p className="muted text-xs mt-2 break-all">
                Drawn from {result.pool} {result.pool === 1 ? "person" : "people"}. Seed {result.seed} — same verify rule as before (first 12 hex of sha256(seed + &quot;:&quot; + sorted handles) mod count). This roll is not written to the saved-draw log.
              </p>
            </>
          ) : null}
        </div>
      )}

      {history.length > 0 && (
        <div className="mb-3">
          <div className="muted text-xs mb-1">This session</div>
          <ul className="text-sm space-y-1">
            {history.map((g, i) => (
              <li key={g.at + "-" + i} className="flex items-center justify-between gap-2">
                <span>
                  @{g.handle}
                  {g.emoji ? (
                    <>
                      {" "}
                      <span className="emoji">{g.emoji}</span>
                    </>
                  ) : null}
                </span>
                <CopyButton text={`@${g.handle}`} label="Copy" />
              </li>
            ))}
          </ul>
        </div>
      )}

      {initial.length > 0 && (
        <div>
          <div className="label mb-1">Saved on your dashboard</div>
          <ul className="text-sm space-y-1">
            {initial.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-2 rounded-lg p-2" style={{ background: "var(--panel-2)" }}>
                <span>
                  <b>@{g.winner_username}</b>{" "}
                  {g.emoji_filter ? <span className="emoji">{g.emoji_filter}</span> : <span className="muted">any</span>}{" "}
                  <span className="muted">· {fmtTime(g.drawn_at)}</span>
                </span>
                {g.winner_username ? <CopyButton text={`@${g.winner_username}`} label="Copy" /> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

