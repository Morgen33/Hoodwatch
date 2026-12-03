"use client";
import { useEffect, useMemo, useState } from "react";

type Props = {
  id: string;
  title: string | null;
  host: string | null;
  total: number;
  unique: number;
  listeners: number;
  minutes: number | null;
  top: { user: string; n: number }[];
  emojis: { emoji: string; n: number }[];
  peak: { t: number; n: number; lift: number | null; emoji: string | null } | null;
  per: string;
  shareUrl: string | null;
  spaceUrl: string;
};

const CARDS = [
  ["top", "Top reactors", "Thank the people who carried the room"],
  ["stats", "By the numbers", "Totals and the emoji people used most"],
  ["peak", "Peak moment", "The minute the room lit up, on the timeline"],
  ["emojis", "Emoji mix", "How the room reacted, by share"],
] as const;
const nf = (n: number) => n.toLocaleString("en-US");
// X counts every link as 23 characters.
const xLength = (s: string) => [...s.replace(/https?:\/\/\S+/g, "x".repeat(23))].length;

export function RecapPack(p: Props) {
  const [size, setSize] = useState<"landscape" | "square">("landscape");
  const [tz, setTz] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || ""), []);
  const img = (card: string, dl = false) =>
    `/api/recap/${p.id}?card=${card}&size=${size}${tz ? `&tz=${encodeURIComponent(tz)}` : ""}${dl ? "&download=1" : ""}`;

  const drafts = useMemo(() => buildDrafts(p, tz), [p, tz]);
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="font-bold">Images</div>
          <div className="ml-auto flex gap-1.5">
            {(["landscape", "square"] as const).map((s) => (
              <button key={s} className={`btn py-1 px-3 text-sm ${size === s ? "btn-primary" : "btn-ghost"}`} onClick={() => setSize(s)}>
                {s === "landscape" ? "16:9 for posts" : "Square"}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {CARDS.map(([card, label, desc]) => (
            <div key={card} className="card p-3 space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img(card)}
                alt={`${label} recap card`}
                className="w-full rounded-lg border"
                style={{ borderColor: "var(--line)", aspectRatio: size === "square" ? "1 / 1" : "16 / 9", background: "var(--panel-2)" }}
                loading="lazy"
              />
              <div className="flex items-center gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-sm">{label}</div>
                  <div className="text-xs muted truncate">{desc}</div>
                </div>
                <a className="btn py-1 px-3 text-sm ml-auto" href={img(card)} target="_blank" rel="noreferrer">Open</a>
                <a className="btn btn-primary py-1 px-3 text-sm" href={img(card, true)}>Download</a>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="font-bold">Draft posts</div>
        <p className="text-xs muted -mt-2">
          Edit freely. &ldquo;Open in X&rdquo; starts a post in X with this text for you to review; attach a downloaded image there before posting.
          {!p.shareUrl && " Make the Space's leaderboard public to add its link to these posts."}
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          {drafts.map((d) => <Draft key={d.key} label={d.label} initial={d.text} />)}
        </div>
      </section>
    </div>
  );
}

function Draft({ label, initial }: { label: string; initial: string }) {
  const [text, setText] = useState(initial);
  const [copied, setCopied] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setText(initial), [initial]);
  const len = xLength(text);
  return (
    <div className="card space-y-2">
      <div className="flex items-center gap-2">
        <div className="font-semibold text-sm">{label}</div>
        <span className={`ml-auto text-xs tabular-nums ${len > 280 ? "" : "muted"}`} style={len > 280 ? { color: "#ff6b6b" } : undefined}>
          {len}/280{len > 280 ? " · needs X Premium" : ""}
        </span>
      </div>
      <textarea className="input min-h-40 text-sm leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex gap-2">
        <button
          className="btn"
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <a className="btn btn-ghost" href={`https://x.com/intent/post?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Open in X</a>
      </div>
    </div>
  );
}

function buildDrafts(p: Props, tz: string) {
  const name = p.title ? `"${p.title}"` : "today's Space";
  const link = p.shareUrl ?? p.spaceUrl;
  const top3 = p.top.slice(0, 3).map((u) => "@" + u.user);
  const top5 = p.top.slice(0, 5);
  const emo = p.emojis.slice(0, 3).map((e) => e.emoji).join("");
  const clock = p.peak
    ? new Date(p.peak.t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", ...(tz ? { timeZone: tz } : {}) })
    : null;
  const listeners = p.listeners > 0 ? `${nf(p.listeners)} listeners at the peak, ` : "";
  const out: { key: string; label: string; text: string }[] = [];

  out.push({
    key: "thanks",
    label: "Thank-you post",
    text: [
      `Thank you to everyone who pulled up to ${name} ${emo}`.trim(),
      "",
      top5.length ? "Top supporters:" : "",
      ...top5.map((u, i) => `${["🥇", "🥈", "🥉", "4.", "5."][i]} @${u.user} (${nf(u.n)})`),
      "",
      `Full leaderboard: ${link}`,
    ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n").trim(),
  });

  out.push({
    key: "numbers",
    label: "By the numbers",
    text: [
      `${name} by the numbers:`,
      "",
      `${nf(p.total)} reactions from ${nf(p.unique)} people`,
      p.listeners > 0 ? `${nf(p.listeners)} peak listeners` : "",
      p.minutes ? `${p.minutes >= 60 ? `${Math.floor(p.minutes / 60)}h ${p.minutes % 60}m` : `${p.minutes} min`} live` : "",
      p.emojis[0] ? `Most-sent reaction: ${p.emojis[0].emoji} (${nf(p.emojis[0].n)})` : "",
      "",
      link,
    ].filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i > 0)).join("\n").trim(),
  });

  if (p.peak && clock) {
    out.push({
      key: "peak",
      label: "Peak moment",
      text: [
        `The room went off at ${clock}${p.peak.emoji ? ` ${p.peak.emoji}` : ""}`,
        "",
        `${nf(p.peak.n)} reactions in a single ${p.per}${p.peak.lift && p.peak.lift >= 1.5 ? `, ${p.peak.lift}× a normal ${p.per}` : ""}.`,
        top3.length ? `Shout-out to ${top3.join(", ")} for keeping the energy up all Space.` : "",
        "",
        link,
      ].filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i > 0)).join("\n").trim(),
    });
  }

  out.push({
    key: "next",
    label: "See you next time",
    text: [
      `${listeners}${nf(p.unique)} of you reacting — that was a good one${emo ? ` ${emo}` : ""}`.replace(/^./, (c) => c.toUpperCase()),
      "",
      top3.length ? `${top3.join(" ")} you were everywhere.` : "",
      "Turn on notifications so you catch the next Space 🔔",
    ].filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i > 0)).join("\n").trim(),
  });
  return out;
}
