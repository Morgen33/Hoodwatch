"use client";
import { useEffect, useState } from "react";

const KEY = (h: string) => `tappedin-note:${h.toLowerCase()}`;
const LABELS = ["VIP", "Sponsor lead", "Co-host material", "Giveaway winner", "Needs a shout-out"];

/** Private notes and labels about a supporter. Kept in this browser. */
export function SupporterNotes({ handle }: { handle: string }) {
  const [text, setText] = useState("");
  const [labels, setLabels] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY(handle)) || "{}");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setText(typeof v.text === "string" ? v.text : "");
      setLabels(Array.isArray(v.labels) ? v.labels.filter((l: unknown) => typeof l === "string") : []);
    } catch {}
  }, [handle]);

  function persist(next: { text?: string; labels?: string[] }) {
    const v = { text: next.text ?? text, labels: next.labels ?? labels };
    if (!v.text.trim() && !v.labels.length) localStorage.removeItem(KEY(handle));
    else localStorage.setItem(KEY(handle), JSON.stringify(v));
    setSaved(true);
    setTimeout(() => setSaved(false), 1200);
  }

  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-2">
        <div className="font-bold">Your notes</div>
        <span className="text-xs muted ml-auto">{saved ? "Saved" : "Private · this browser only"}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {LABELS.map((l) => {
          const on = labels.includes(l);
          return (
            <button
              key={l}
              className={`btn py-1 px-2.5 text-xs ${on ? "btn-primary" : ""}`}
              onClick={() => {
                const next = on ? labels.filter((x) => x !== l) : [...labels, l];
                setLabels(next);
                persist({ labels: next });
              }}
            >
              {l}
            </button>
          );
        })}
      </div>
      <textarea
        className="input min-h-24"
        placeholder="e.g. Runs a wallet project, asked about sponsoring in March"
        value={text}
        maxLength={2000}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => persist({})}
      />
    </section>
  );
}
