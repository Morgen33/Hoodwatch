"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Opt = { id: string; title: string | null; space_id: string; started_at: string };

/** Multi-select of Spaces that writes `?ids=a,b,c` to the given path. */
export function SpacePicker({ path, spaces, selected, max = 6, cta = "Compare" }: { path: string; spaces: Opt[]; selected: string[]; max?: number; cta?: string }) {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>(selected);
  const [showAll, setShowAll] = useState(false);
  const list = showAll ? spaces : spaces.slice(0, 12);
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  return (
    <div className="card space-y-3 no-print">
      <div className="flex flex-wrap items-center gap-2">
        <div className="label">Pick up to {max} Spaces</div>
        <span className="text-xs muted">{picked.length} selected</span>
        <div className="ml-auto flex gap-2">
          <button className="btn btn-ghost py-1.5" onClick={() => setPicked(spaces.slice(0, Math.min(max, 3)).map((s) => s.id))}>Last 3</button>
          <button className="btn btn-primary py-1.5" disabled={picked.length < 1} onClick={() => router.push(`${path}?ids=${picked.join(",")}`)}>{cta}</button>
        </div>
      </div>
      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((s) => {
          const on = picked.includes(s.id);
          const full = !on && picked.length >= max;
          return (
            <label key={s.id} className={`flex items-center gap-2 text-sm rounded-lg px-2.5 py-1.5 ${full ? "opacity-50" : "cursor-pointer"}`} style={{ background: "var(--panel-2)" }}>
              <input
                type="checkbox"
                checked={on}
                disabled={full}
                onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((x) => x !== s.id))}
              />
              <span className="truncate">{s.title || `Space ${s.space_id}`}</span>
              <span className="ml-auto muted text-xs shrink-0">{day(s.started_at)}</span>
            </label>
          );
        })}
      </div>
      {spaces.length > 12 && (
        <button className="text-sm link" onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `Show all ${spaces.length}`}</button>
      )}
    </div>
  );
}
