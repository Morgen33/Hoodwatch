"use client";
import { CopyButton } from "@/components/CopyButton";

const nf = new Intl.NumberFormat("en-US");

export function SponsorBlurb(p: {
  brand: string;
  emoji: string;
  total: number;
  supporters: number;
  shareOfReactors: number | null;
  peak: { t: number; n: number } | null;
  spaces: number;
  listeners: number;
  per: string;
}) {
  const when = p.peak ? new Date(p.peak.t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : null;
  const text = [
    `${p.brand} × Tapped In: ${nf.format(p.supporters)} people sent ${p.emoji} ${nf.format(p.total)} times across ${p.spaces} ${p.spaces === 1 ? "Space" : "Spaces"}.`,
    p.shareOfReactors != null ? `That's ${p.shareOfReactors}% of everyone who reacted.` : null,
    p.peak && when ? `Peak: ${nf.format(p.peak.n)} in one ${p.per} at ${when}.` : null,
    p.listeners ? `Peak listeners combined: ${nf.format(p.listeners)}.` : null,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="card space-y-2">
      <div className="flex items-center gap-2">
        <div className="font-bold">Summary for the sponsor</div>
        <span className="ml-auto no-print"><CopyButton text={text} label="Copy summary" /></span>
      </div>
      <p className="text-sm leading-relaxed">{text}</p>
    </div>
  );
}

export function PrintButton() {
  return (
    <button className="btn" onClick={() => window.print()}>
      Print / save PDF
    </button>
  );
}
