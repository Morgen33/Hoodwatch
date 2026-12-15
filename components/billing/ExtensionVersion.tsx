"use client";
import { useEffect, useState } from "react";

const newer = (a: string, b: string) => {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
  return false;
};

/** Says whether the extension in this browser is up to date. Only builds from v1.26 announce themselves here. */
export function ExtensionVersion({ latest }: { latest: string }) {
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source === window && e.origin === window.location.origin && e.data?.tappedin === "ext-present") setMine(String(e.data.version || ""));
    };
    window.addEventListener("message", on);
    window.postMessage({ tappedin: "ping" }, window.location.origin);
    return () => window.removeEventListener("message", on);
  }, []);
  if (!mine) return null;
  return newer(latest, mine) ? (
    <div className="card text-sm" style={{ borderColor: "var(--accent)" }}>
      Your extension is v{mine}; v{latest} is out. Download the new zip below, replace your old extension folder with it, then open chrome://extensions and press the reload arrow on Tapped In.
    </div>
  ) : (
    <p className="text-xs muted">Extension detected: v{mine}, up to date.</p>
  );
}
