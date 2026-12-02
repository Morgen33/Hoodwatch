"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { giveawayEmojiChoices } from "@/lib/emoji";

type SpaceOpt = { id: string; title: string | null; space_id: string; started_at: string };
type Tag = { brand: string; emoji: string; spaces: string };

const KEY = "tappedin-sponsor-tags";

function loadTags(): Tag[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((t) => t && typeof t.emoji === "string") : [];
  } catch {
    return [];
  }
}

export function SponsorControls({
  spaces,
  selected,
  brand: brand0,
  emoji: emoji0,
  seen,
  all: all0,
}: {
  spaces: SpaceOpt[];
  selected: string[];
  brand: string;
  emoji: string | null;
  seen: string[];
  all: boolean;
}) {
  const router = useRouter();
  const [brand, setBrand] = useState(brand0);
  const [emoji, setEmoji] = useState(emoji0 ?? "");
  const [all, setAll] = useState(all0);
  const [picked, setPicked] = useState<Set<string>>(new Set(selected));
  const [tags, setTags] = useState<Tag[]>([]);
  const [showAll, setShowAll] = useState(false);
  const choices = useMemo(() => giveawayEmojiChoices(seen), [seen]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setTags(loadTags()), []);

  const spacesParam = all ? "all" : [...picked].join(",");
  function run(next?: Partial<{ brand: string; emoji: string; spaces: string }>) {
    const p = new URLSearchParams();
    const b = next?.brand ?? brand;
    const e = next?.emoji ?? emoji;
    const s = next?.spaces ?? spacesParam;
    if (b) p.set("brand", b);
    if (e) p.set("emoji", e);
    if (s) p.set("spaces", s);
    router.push(`/dashboard/sponsors?${p.toString()}`);
  }
  function saveTag() {
    if (!emoji) return;
    const t: Tag = { brand: brand.trim() || "Sponsor", emoji, spaces: spacesParam };
    const next = [t, ...tags.filter((x) => !(x.brand === t.brand && x.emoji === t.emoji))].slice(0, 30);
    setTags(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  }
  function removeTag(i: number) {
    const next = tags.filter((_, j) => j !== i);
    setTags(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  }
  const visibleSpaces = showAll ? spaces : spaces.slice(0, 8);
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  return (
    <div className="card space-y-4 no-print">
      {tags.length > 0 && (
        <div>
          <div className="label mb-1.5">Saved sponsor tags</div>
          <div className="flex flex-wrap gap-2">
            {tags.map((t, i) => (
              <span key={t.brand + t.emoji + i} className="inline-flex items-center rounded-full pl-1 pr-1 py-0.5" style={{ background: "var(--panel-2)", border: "1px solid var(--line)" }}>
                <button
                  className="px-2 py-1 text-sm font-semibold hover:opacity-80"
                  onClick={() => {
                    setBrand(t.brand);
                    setEmoji(t.emoji);
                    run({ brand: t.brand, emoji: t.emoji, spaces: t.spaces || spacesParam });
                  }}
                >
                  <span className="emoji">{t.emoji}</span> {t.brand}
                </button>
                <button className="px-1.5 muted hover:text-white" aria-label={`Remove ${t.brand}`} onClick={() => removeTag(i)}>×</button>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="space-y-1">
          <span className="label">Sponsor or brand</span>
          <input className="input" placeholder="e.g. Acme Wallet" value={brand} maxLength={80} onChange={(e) => setBrand(e.target.value)} />
        </label>
      </div>

      <div>
        <div className="label mb-1.5">Their call-to-action emoji</div>
        <div className="flex flex-wrap gap-1.5">
          {choices.map((e) => (
            <button key={e} type="button" className={`btn text-lg px-2.5 py-1 ${emoji === e ? "btn-primary" : ""}`} onClick={() => setEmoji(e)} aria-label={`Use ${e}`}>
              <span className="emoji">{e}</span>
            </button>
          ))}
        </div>
        <p className="text-xs muted mt-1.5">Skin-tone versions count toward the same emoji, and ❤ and ❤️ count as one.</p>
      </div>

      <div>
        <div className="flex items-center gap-3 mb-1.5">
          <span className="label">Spaces</span>
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> All my Spaces
          </label>
        </div>
        {!all && (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {visibleSpaces.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm rounded-lg px-2.5 py-1.5 cursor-pointer" style={{ background: "var(--panel-2)" }}>
                <input
                  type="checkbox"
                  checked={picked.has(s.id)}
                  onChange={(e) => {
                    const n = new Set(picked);
                    if (e.target.checked) n.add(s.id);
                    else n.delete(s.id);
                    setPicked(n);
                  }}
                />
                <span className="truncate">{s.title || `Space ${s.space_id}`}</span>
                <span className="ml-auto muted text-xs shrink-0">{day(s.started_at)}</span>
              </label>
            ))}
          </div>
        )}
        {!all && spaces.length > 8 && (
          <button className="text-sm link mt-1.5" onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `Show all ${spaces.length}`}</button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={!emoji || (!all && !picked.size)} onClick={() => run()}>Build report</button>
        <button className="btn" disabled={!emoji} onClick={saveTag}>Save tag</button>
      </div>
      <p className="text-xs muted">Saved tags live in this browser only.</p>
    </div>
  );
}
