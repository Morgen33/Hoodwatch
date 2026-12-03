"use client";
import { useEffect, useState } from "react";

/** "X of 25 founding spots left", refreshed every 30 seconds. */
export function FoundingCounter({ initial, total }: { initial: number | null; total: number }) {
  const [left, setLeft] = useState(initial);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const r = await fetch("/api/billing/founding", { cache: "no-store" });
        const j = (await r.json()) as { left: number | null };
        if (alive && typeof j.left === "number") setLeft(j.left);
      } catch {}
    };
    const id = setInterval(tick, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  if (left == null) return <span>Only {total} founding spots, ever</span>;
  if (left === 0) return <span>All {total} founding spots are taken</span>;
  return (
    <span>
      <b className="tabular-nums">{left}</b> of {total} founding spots left
    </span>
  );
}
