import { notFound } from "next/navigation";
import { embedAllowed, getPublicSpace } from "@/lib/public-space";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Wordmark } from "@/components/Wordmark";

export const metadata = { title: "Leaderboard · Tapped In", robots: { index: false } };

const nf = new Intl.NumberFormat("en-US");

/** Compact, frameable leaderboard: /embed/<slug>?n=10&theme=light */
export default async function Embed({ params, searchParams }: PageProps<"/embed/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const n = Math.min(25, Math.max(3, parseInt(one(sp.n), 10) || 10));
  const light = one(sp.theme) === "light";
  const found = await getPublicSpace(slug);
  if (!found) notFound();
  const allowed = await embedAllowed(slug);
  const s = allowed ? found : null;
  const href = `/s/${slug}`;

  return (
    <div className={`${light ? "theme-light" : ""} fixed inset-0 overflow-auto`} style={{ background: "var(--bg)", color: "var(--text)" }}>
      {s?.live && <AutoRefresh seconds={15} />}
      <div className="p-3 space-y-2.5">
        {!s ? (
          <p className="text-sm muted p-2">{found && !allowed ? <>This embed comes with the full Tapped In plan. <a className="link" href={href} target="_blank" rel="noreferrer">See the leaderboard ↗</a></> : "This leaderboard isn\u2019t public."}</p>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <a href={href} target="_blank" rel="noreferrer" className="shrink-0"><Wordmark className="text-base" /></a>
              {s.live ? <span className="pill pill-live">● live</span> : <span className="pill">final</span>}
              <span className="ml-auto text-xs muted tabular-nums shrink-0">{nf.format(s.total)} reactions · {nf.format(s.unique)} people</span>
            </div>
            <a href={href} target="_blank" rel="noreferrer" className="block font-bold leading-tight truncate hover:underline">{s.title || "X Space"}</a>
            <ol className="rounded-xl overflow-hidden" style={{ background: "var(--panel)", border: "1px solid var(--line)" }}>
              {s.leaderboard.slice(0, n).map((u, i) => (
                <li key={u.username} className="flex items-center gap-2 px-3 py-2 text-sm border-t first:border-t-0" style={{ borderColor: "var(--line)" }}>
                  <span className="tabular-nums w-6 shrink-0 font-bold" style={{ color: i < 3 ? "var(--accent)" : "var(--muted)" }}>{i + 1}</span>
                  <a className="min-w-0 truncate hover:underline" href={`https://x.com/${u.username}`} target="_blank" rel="noreferrer">
                    <span className="font-semibold">{u.display_name || u.username}</span> <span className="muted">@{u.username}</span>
                  </a>
                  <span className="ml-auto flex items-center gap-1.5 shrink-0">
                    {Object.entries(u.emojis).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([e]) => <span key={e} className="emoji">{e}</span>)}
                    <b className="tabular-nums">{nf.format(u.total)}</b>
                  </span>
                </li>
              ))}
              {!s.leaderboard.length && <li className="px-3 py-3 text-sm muted">No reactions yet.</li>}
            </ol>
            <div className="flex text-xs muted">
              <a className="hover:underline" href={href} target="_blank" rel="noreferrer">Full leaderboard ↗</a>
              <span className="ml-auto">Powered by Tapped In</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
