"use client";
import { useState } from "react";

/** Copy-paste iframe code for a Space's public leaderboard. */
export function EmbedCode({ origin, slug }: { origin: string; slug: string }) {
  const [n, setN] = useState(10);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [copied, setCopied] = useState(false);
  const src = `${origin}/embed/${slug}?n=${n}${theme === "light" ? "&theme=light" : ""}`;
  const height = 150 + n * 41;
  const code = `<iframe src="${src}" width="100%" height="${height}" style="border:0;border-radius:14px;max-width:480px" title="Tapped In leaderboard" loading="lazy"></iframe>`;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="label">Embed</span>
        {[5, 10, 25].map((v) => (
          <button key={v} className={`btn py-1 px-2.5 text-xs ${n === v ? "btn-primary" : "btn-ghost"}`} onClick={() => setN(v)}>Top {v}</button>
        ))}
        {(["dark", "light"] as const).map((t) => (
          <button key={t} className={`btn py-1 px-2.5 text-xs ${theme === t ? "btn-primary" : "btn-ghost"}`} onClick={() => setTheme(t)}>{t === "dark" ? "Dark" : "Light"}</button>
        ))}
        <a className="link text-xs ml-auto" href={src} target="_blank" rel="noreferrer">Preview</a>
      </div>
      <div className="flex gap-2">
        <input readOnly value={code} className="input font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Embed code" />
        <button
          className="btn"
          onClick={async () => {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="text-xs muted">Paste into a website, Notion embed block or stream overlay (as a browser source). It updates itself while the Space is live.</p>
    </div>
  );
}
