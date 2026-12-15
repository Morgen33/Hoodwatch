"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Link = "unknown" | "present" | "connecting" | "connected" | "failed";

export function KeyGenerator({ hasKey }: { hasKey: boolean }) {
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [link, setLink] = useState<Link>("unknown");
  const keyRef = useRef<string | null>(null);

  // The extension (v1.26+) announces itself on this page and can take the key directly, so nothing has to be pasted.
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.source !== window || e.origin !== window.location.origin || !e.data) return;
      if (e.data.tappedin === "ext-present") setLink((l) => (l === "unknown" ? "present" : l));
      if (e.data.tappedin === "connect-result") setLink(e.data.ok ? "connected" : "failed");
    }
    window.addEventListener("message", onMessage);
    window.postMessage({ tappedin: "ping" }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  function sendToExtension(k: string) {
    setLink("connecting");
    window.postMessage({ tappedin: "connect", key: k }, window.location.origin);
    // No answer means the extension isn't there (or is an older build): fall back to copy and paste.
    setTimeout(() => setLink((l) => (l === "connecting" ? "failed" : l)), 4000);
  }

  async function generate() {
    if (hasKey && !key && !confirm("This replaces your current key. The extension will need the new one. Continue?")) return;
    setBusy(true);
    setErr(null);
    const { data, error } = await createClient().rpc("rotate_ingest_token");
    setBusy(false);
    if (error) return setErr(error.message);
    const k = data as string;
    keyRef.current = k;
    setKey(k);
    setCopied(false);
    if (link === "present" || link === "unknown") sendToExtension(k);
  }

  return (
    <div className="space-y-3">
      {key ? (
        <>
          {link === "connected" ? (
            <p className="text-sm" style={{ color: "var(--accent)" }}>Connected. Your extension has the new key. Reload your x.com tab and you are set. Nothing to paste.</p>
          ) : (
            <>
              <div className="flex gap-2">
                <input readOnly value={key} className="input font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    await navigator.clipboard.writeText(key);
                    setCopied(true);
                  }}
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="text-xs" style={{ color: "var(--accent)" }}>
                {link === "connecting"
                  ? "Sending it to your extension…"
                  : "Copy it now, we only show it once. Paste it into the extension popup. (Extension v1.26 and later connects by itself.)"}
              </p>
            </>
          )}
        </>
      ) : (
        <button className="btn btn-primary" onClick={generate} disabled={busy}>
          {busy ? "Generating…" : hasKey ? "Generate a new key" : "Generate my key"}
        </button>
      )}
      {link === "present" && !key && <p className="text-xs muted">Your extension is here. A new key will be sent to it automatically.</p>}
      {hasKey && !key && <p className="text-xs muted">You already have a key set up. Lost it? Generate a new one.</p>}
      {err && <p className="text-sm" style={{ color: "var(--hot)" }}>{err}</p>}
    </div>
  );
}
