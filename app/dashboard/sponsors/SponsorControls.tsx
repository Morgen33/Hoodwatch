"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { giveawayEmojiChoices } from "@/lib/emoji";
import { deleteSponsorTag, importSponsorTags, saveSponsorTag } from "./actions";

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
  dbTags,
}: {
  spaces: SpaceOpt[];
  selected: string[];
  brand: string;
  emoji: string | null;
  seen: string[];
  all: boolean;
  /** Tags from the account, or null when the sponsor_tags table isn't set up (browser-only mode). */
  dbTags: Tag[] | null;
}) {
  const router = useRouter();
  const [brand, setBrand] = useState(brand0);
  const [emoji, setEmoji] = useState(emoji0 ?? "");
  const [all, setAll] = useState(all0);
  const [picked, setPicked] = useState<Set<string>>(new Set(selected));
  const db = dbTags !== null;
  const [local, setLocal] = useState<Tag[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const tags = db ? dbTags! : local;
  const keyOf = (t: Tag) => t.brand + "\u0000" + t.emoji;
  const toMove = db ? local.filter((t) => !dbTags!.some((d) => keyOf(d) === keyOf(t))) : [];
  const [showAll, setShowAll] = useState(false);
  const choices = useMemo(() => giveawayEmojiChoices(seen), [seen]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setLocal(loadTags()), []);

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
  function saveLocal(next: Tag[]) {
    setLocal(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  }
  async function saveTag() {
    if (!emoji) return;
    const t: Tag = { brand: brand.trim() || "Sponsor", emoji, spaces: spacesParam };
    if (db) {
      setBusy(true);
      const r = await saveSponsorTag(t).catch(() => ({ ok: false }));
      setBusy(false);
      if (r.ok) {
        setNote(null);
        router.refresh();
        return;
      }
      setNote("Couldn't save to your account, so it's saved in this browser for now.");
    }
    saveLocal([t, ...local.filter((x) => keyOf(x) !== keyOf(t))].slice(0, 30));
  }
  async function removeTag(t: Tag) {
    if (db && dbTags!.some((d) => keyOf(d) === keyOf(t))) {
      setBusy(true);
      await deleteSponsorTag({ brand: t.brand, emoji: t.emoji }).catch(() => null);
      setBusy(false);
      router.refresh();
    }
    if (local.some((x) => keyOf(x) === keyOf(t))) saveLocal(local.filter((x) => keyOf(x) !== keyOf(t)));
  }
  async function moveToAccount() {
    setBusy(true);
    const r = await importSponsorTags(toMove).catch(() => ({ ok: false }));
    setBusy(false);
    if (r.ok) {
      saveLocal([]);
      setNote(null);
      router.refresh();
    } else setNote("Couldn't move them right now. They're still in this browser.");
  }
  const visibleSpaces = showAll ? spaces : spaces.slice(0, 8);
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  return (
    <div className="card space-y-4 no-print">
      {toMove.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm" style={{ background: "var(--panel-2)" }}>
          <span>{toMove.length} saved {toMove.length === 1 ? "tag is" : "tags are"} only in this browser.</span>
          <button className="btn py-1 px-3 ml-auto" disabled={busy} onClick={moveToAccount}>Move to my account</button>
        </div>
      )}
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
                <button className="px-1.5 muted hover:text-white" aria-label={`Remove ${t.brand}`} disabled={busy} onClick={() => removeTag(t)}>×</button>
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
        <button className="btn" disabled={!emoji || busy} onClick={saveTag}>Save tag</button>
      </div>
      <p className="text-xs muted">
        {note ?? (db ? "Saved tags are stored on your account, so they show up on any device." : "Saved tags live in this browser for now.")}
      </p>
    </div>
  );
}
