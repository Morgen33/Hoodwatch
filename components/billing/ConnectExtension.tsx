import Link from "next/link";
import { KeyGenerator } from "@/app/dashboard/extension/KeyGenerator";
import { LocalTime } from "@/components/LocalTime";

/** The extension checks in every few minutes while Chrome is open, so half an hour of silence means it isn't connected right now. */
function checkedInLately(seenAt: string | null) {
  return !!seenAt && new Date().getTime() - new Date(seenAt).getTime() < 30 * 60_000;
}

/**
 * The step after unlocking: the plan lives on the account, but the Chrome extension only sees it through the key.
 * Shows whether the extension has checked in, and walks through connecting it.
 */
export function ConnectExtension({
  hasKey,
  seenAt,
  highlight,
}: {
  hasKey: boolean;
  seenAt: string | null;
  highlight?: boolean;
}) {
  const recent = checkedInLately(seenAt);
  return (
    <section id="connect" className="card space-y-4 scroll-mt-6" style={highlight ? { borderColor: "var(--accent)" } : undefined}>
      <div className="flex flex-wrap items-start gap-3">
        <div>
          <div className="eyebrow">{highlight ? "Next step" : "Chrome extension"}</div>
          <h2 className="mt-1 font-display text-2xl tracking-tight">Connect your extension</h2>
          <p className="text-sm muted mt-1">
            Your plan is on your account. The extension finds out about it through your key, so it needs the key from this account.
          </p>
        </div>
        <div className="ml-auto text-sm text-right">
          <div className="label">Status</div>
          <div className="mt-1" style={{ color: recent ? "var(--accent)" : undefined }}>
            {seenAt ? (
              <>
                {recent ? "Connected" : "Last checked in"} · <LocalTime t={seenAt} />
              </>
            ) : (
              <span className="muted">{hasKey ? "Not heard from yet" : "Not connected"}</span>
            )}
          </div>
        </div>
      </div>

      <ol className="space-y-4 text-sm">
        <li className="flex gap-3">
          <span className="font-display text-xl leading-none" style={{ color: "var(--accent)" }}>1</span>
          <div className="flex-1 space-y-2">
            <div>Generate your key and copy it.</div>
            <KeyGenerator hasKey={hasKey} />
          </div>
        </li>
        <li className="flex gap-3">
          <span className="font-display text-xl leading-none" style={{ color: "var(--accent)" }}>2</span>
          <div>Click the Tapped In icon in Chrome&apos;s toolbar, paste the key, and press <b>Save key</b>. It should say Connected.</div>
        </li>
        <li className="flex gap-3">
          <span className="font-display text-xl leading-none" style={{ color: "var(--accent)" }}>3</span>
          <div>Reload your x.com tab. The panel picks up your plan on its own.</div>
        </li>
      </ol>

      <p className="text-xs muted">
        Haven&apos;t installed the extension yet? Do that first: <Link className="link" href="/dashboard/extension">download it and load it in Chrome</Link>. A new key replaces the old one,
        so paste it into every browser you use. The status above updates when the extension checks in (it does that every few minutes, or when you click its icon).
      </p>
    </section>
  );
}
