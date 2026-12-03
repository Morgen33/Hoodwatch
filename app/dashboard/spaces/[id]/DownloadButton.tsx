"use client";
import { useEffect, useState } from "react";

/** CSV of emoji totals and reactors, plus a shareable Tapped In card, for this Space. */
export function DownloadButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [tz, setTz] = useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || ""), []);
  const tzQ = tz ? `tz=${encodeURIComponent(tz)}` : "";
  const csv = `/api/export/space/${id}/summary${tzQ ? `?${tzQ}` : ""}`;
  const png = `/api/recap/${id}?card=share&size=landscape&download=1${tzQ ? `&${tzQ}` : ""}`;

  return (
    <div className="relative">
      <button type="button" className="btn" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu">
        Download
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-1 w-64 rounded-lg border p-1 text-sm"
          style={{ background: "var(--panel)", borderColor: "var(--line)" }}
        >
          <a role="menuitem" className="block rounded-md px-3 py-2 hover:opacity-90" href={csv} onClick={() => setOpen(false)}>
            CSV — emojis and reactors
          </a>
          <a role="menuitem" className="block rounded-md px-3 py-2 hover:opacity-90" href={png} onClick={() => setOpen(false)}>
            PNG card — emoji mix and top 5
          </a>
        </div>
      )}
    </div>
  );
}
