import { fmtNum } from "@/lib/format";
import { profileHref } from "@/components/PersonLink";
import Link from "next/link";
import { MIGRATION_PATH, ROLE_LABEL, ROLE_RANK, type Participant } from "@/lib/participants";

type Reactor = { username: string; display_name: string | null; total: number };

function Chip({ p, tag, tone }: { p: { handle: string | null; display_name: string | null; avatar_url?: string | null }; tag?: string; tone?: "accent" | "muted" }) {
  const label = p.display_name || (p.handle ? `@${p.handle}` : "Unnamed");
  const inner = (
    <>
      {p.avatar_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.avatar_url} alt="" width={22} height={22} className="rounded-full shrink-0" />
      ) : (
        <span className="rounded-full shrink-0 inline-flex items-center justify-center text-[10px] font-bold" style={{ width: 22, height: 22, background: "var(--panel)", color: "var(--muted)" }}>
          {(p.handle || "?").slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="text-sm font-semibold truncate max-w-[140px]">{label}</span>
      {p.handle && <span className="text-xs muted truncate max-w-[120px]">@{p.handle}</span>}
      {tag && <span className="text-[10px] uppercase tracking-wide" style={{ color: tone === "accent" ? "var(--accent)" : "var(--muted)" }}>{tag}</span>}
    </>
  );
  const cls = "flex items-center gap-2 rounded-full pl-1 pr-3 py-1 hover:opacity-90";
  return p.handle ? (
    <Link href={profileHref(p.handle)} className={cls} style={{ background: "var(--panel-2)" }}>{inner}</Link>
  ) : (
    <span className={cls} style={{ background: "var(--panel-2)" }}>{inner}</span>
  );
}

/** Who was in the Space: stage, the listeners X showed us, and how that lines up with who reacted. */
export function WhoWasThere({ available, rows, reactors, listenerTotal }: { available: boolean; rows: Participant[]; reactors: Reactor[]; listenerTotal: number | null }) {
  if (!available) {
    return (
      <section className="card space-y-1">
        <div className="font-bold">Who was there</div>
        <p className="text-sm muted">
          Not switched on yet. Run <code>{MIGRATION_PATH}</code> once in the Supabase SQL editor, then use extension v1.9.5 or newer.
        </p>
      </section>
    );
  }
  const reacted = new Map(reactors.map((r) => [r.username.toLowerCase(), r]));
  const stage = rows.filter((p) => p.role !== "listener").sort((a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role]);
  const listeners = rows.filter((p) => p.role === "listener");
  const seen = new Set(rows.map((p) => p.handle?.toLowerCase()).filter(Boolean) as string[]);
  const reactedListeners = listeners.filter((p) => p.handle && reacted.has(p.handle.toLowerCase()));
  const silent = listeners.filter((p) => !p.handle || !reacted.has(p.handle.toLowerCase()));
  const reactedNotSeen = reactors.filter((r) => !seen.has(r.username.toLowerCase()));
  const total = listenerTotal != null && listenerTotal > 0 ? Math.max(listenerTotal, listeners.length) : null;

  if (!rows.length) {
    return (
      <section className="card space-y-1">
        <div className="font-bold">Who was there</div>
        <p className="text-sm muted">No one captured for this Space yet. Extension v1.9.5 records who X shows in the Space while you&apos;re in it.</p>
      </section>
    );
  }

  const ordered = [
    ...reactedListeners.sort((a, b) => (reacted.get(b.handle!.toLowerCase())!.total - reacted.get(a.handle!.toLowerCase())!.total)),
    ...silent,
  ].slice(0, 300);

  return (
    <section className="card space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <div className="font-bold">Who was there</div>
        <div className="text-sm muted">
          {fmtNum(listeners.length)}{total != null ? ` of ${fmtNum(total)}` : ""} listeners captured
        </div>
      </div>

      {stage.length > 0 && (
        <div className="space-y-2">
          <div className="label">On stage</div>
          <div className="flex flex-wrap gap-2">
            {stage.map((p) => {
              const r = p.handle ? reacted.get(p.handle.toLowerCase()) : undefined;
              return <Chip key={p.key} p={p} tag={ROLE_LABEL[p.role] + (r ? ` · ${fmtNum(r.total)} reactions` : "")} />;
            })}
          </div>
        </div>
      )}

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <div className="card" style={{ background: "var(--panel-2)" }}><div className="label">Listeners captured</div><div className="text-2xl font-extrabold tabular-nums">{fmtNum(listeners.length)}</div>{total != null && <div className="text-xs muted">of {fmtNum(total)} X counted</div>}</div>
        <div className="card" style={{ background: "var(--panel-2)" }}><div className="label">Listeners who reacted</div><div className="text-2xl font-extrabold tabular-nums">{fmtNum(reactedListeners.length)}</div></div>
        <div className="card" style={{ background: "var(--panel-2)" }}><div className="label">Silent listeners</div><div className="text-2xl font-extrabold tabular-nums">{fmtNum(silent.length)}</div><div className="text-xs muted">captured, no reactions</div></div>
        <div className="card" style={{ background: "var(--panel-2)" }}><div className="label">Reacted, not in list</div><div className="text-2xl font-extrabold tabular-nums">{fmtNum(reactedNotSeen.length)}</div><div className="text-xs muted">X didn&apos;t show them to us</div></div>
      </div>

      {ordered.length > 0 && (
        <div className="space-y-2">
          <div className="label">Listeners</div>
          <div className="flex flex-wrap gap-2">
            {ordered.map((p) => {
              const r = p.handle ? reacted.get(p.handle.toLowerCase()) : undefined;
              return <Chip key={p.key} p={p} tag={r ? `${fmtNum(r.total)} reactions` : "silent"} tone={r ? "accent" : "muted"} />;
            })}
          </div>
          {listeners.length > ordered.length && <p className="text-xs muted">Showing {fmtNum(ordered.length)} of {fmtNum(listeners.length)}. The CSV has everyone.</p>}
        </div>
      )}

      <p className="text-xs muted">
        X only shows a sample of listeners (roughly 50 at a time) to anyone in the Space, so this list is the people we saw while you were there, not the whole audience. Speakers and co-hosts are complete.
      </p>
    </section>
  );
}
