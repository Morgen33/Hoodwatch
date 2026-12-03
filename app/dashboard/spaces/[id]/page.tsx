import Link from "next/link";
import { PersonLink } from "@/components/PersonLink";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/supabase/server";
import { fmtNum } from "@/lib/format";
import { LocalTime } from "@/components/LocalTime";
import type { Giveaway, Summary } from "@/lib/types";
import { PeakTimeline } from "@/components/PeakTimeline";
import { bucketize, fetchReactions, findPeaks, pickBucketSecs } from "@/lib/stats";
import { GiveawayPanel } from "./GiveawayPanel";
import { DownloadButton } from "./DownloadButton";
import { PostToJumbotron } from "./PostToJumbotron";
import { SITE, buildPost } from "@/lib/jumbotron";
import { WhoWasThere } from "@/components/WhoWasThere";
import { loadParticipants } from "@/lib/participants";
import { AutoRefresh } from "@/components/AutoRefresh";
import { CopyButton } from "@/components/CopyButton";
import { EmbedCode } from "@/components/EmbedCode";
import { isLive } from "@/lib/live";
import { headers } from "next/headers";
import { InsightGrid, OnStage, HostLine, type Analytics } from "@/components/SpaceInsights";
import { mergeEmojiTallies, mergeLeaderboard, uniqueEmojis } from "@/lib/emoji";
import { getEntitlement } from "@/lib/billing/entitlements";
import { FREE_SPACE_LIMIT, planAllows } from "@/lib/billing/plans";
import { UpgradeCard } from "@/components/billing/Gate";

export default async function SpacePage({ params }: PageProps<"/dashboard/spaces/[id]">) {
  const { id } = await params;
  const { supabase, user } = await getUser();

  const { data: space } = await supabase
    .from("spaces")
    .select("id, space_id, title, started_at, ended_at, last_activity_at, peak_listeners, total_reactions, share_slug, share_public")
    .eq("id", id)
    .maybeSingle();
  if (!space) notFound();

  // Free plan: only the latest few Spaces open. Older ones stay saved for when the host upgrades.
  const ent = await getEntitlement();
  if (!planAllows(ent.plan, "history")) {
    const { data: recent } = await supabase.from("spaces").select("id").order("started_at", { ascending: false }).limit(FREE_SPACE_LIMIT);
    if (!(recent ?? []).some((r) => r.id === id)) {
      return (
        <div className="space-y-4">
          <Link href="/dashboard" className="text-sm muted hover:underline">← Spaces</Link>
          <h1 className="text-3xl font-black tracking-tight">{space.title || `Space ${space.space_id}`}</h1>
          <UpgradeCard feature="history" />
        </div>
      );
    }
  }

  const [{ data: summary }, { data: giveaways }, { data: analytics }, { data: profile }, rx, people] = await Promise.all([
    supabase.rpc("space_summary", { p_space: id }),
    supabase.from("giveaways").select("*").eq("space_uuid", id).order("drawn_at", { ascending: false }),
    supabase.rpc("space_analytics", { p_space: id }),
    user
      ? supabase.from("profiles").select("x_handle").eq("id", user.id).maybeSingle()
      : Promise.resolve({ data: null as { x_handle: string | null } | null }),
    fetchReactions(supabase, { spaces: [id] }, 200_000),
    loadParticipants(supabase, id),
  ]);
  const a = analytics as Analytics | null;
  const raw = summary as Summary;
  const s: Summary = raw
    ? { ...raw, emojis: mergeEmojiTallies(raw.emojis ?? []), leaderboard: mergeLeaderboard(raw.leaderboard ?? []) }
    : raw;
  const live = isLive(space.ended_at, space.last_activity_at);
  const span = rx.rows.length ? rx.rows[rx.rows.length - 1].t - rx.rows[0].t : 0;
  const bucketSecs = s?.bucket_secs || pickBucketSecs(span);
  const buckets = bucketize(rx.rows, bucketSecs);
  const peaks = findPeaks(buckets, 5);
  const occupancy = (s?.occupancy ?? []).map((o) => ({ t: +new Date(o.t), n: o.n }));
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const shareUrl = `${origin}/s/${space.share_slug}`;
  // Private Spaces get the plain site link in the post; only a shared Space links to its leaderboard.
  const postText = buildPost({
    title: space.title,
    total: s?.total ?? 0,
    emojis: s?.emojis ?? [],
    reactors: s?.leaderboard ?? [],
    winner: (giveaways ?? []).find((g) => g.winner_username)?.winner_username ?? null,
    shareUrl: space.share_public && space.share_slug ? `${SITE}/s/${space.share_slug}` : null,
  });

  async function toggleShare() {
    "use server";
    const { supabase, user } = await getUser();
    await supabase.from("spaces").update({ share_public: !space!.share_public }).eq("id", id);
    revalidatePath(`/dashboard/spaces/${id}`);
    if (space!.share_slug) {
      revalidatePath(`/s/${space!.share_slug}`);
      revalidatePath(`/embed/${space!.share_slug}`);
      revalidatePath(`/api/public/${space!.share_slug}`);
    }
  }

  async function rename(formData: FormData) {
    "use server";
    const title = String(formData.get("title") ?? "").trim().slice(0, 200);
    const { supabase, user } = await getUser();
    await supabase.from("spaces").update({ title: title || null }).eq("id", id);
    revalidatePath(`/dashboard/spaces/${id}`);
  }

  return (
    <div className="space-y-6">
      {live && <AutoRefresh seconds={10} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link href="/dashboard" className="text-sm muted hover:underline">← Spaces</Link>
          <form action={rename} className="mt-1 flex items-center gap-2">
            <input
              name="title"
              defaultValue={space.title ?? ""}
              placeholder={`Space ${space.space_id}`}
              className="bg-transparent text-3xl font-black tracking-tight outline-none w-full min-w-0 border-b border-transparent focus:border-[color:var(--line)]"
              aria-label="Space title"
            />
          </form>
          <div className="mt-1 flex items-center gap-2 text-sm muted">
            <LocalTime t={space.started_at} /> ·{" "}
            <a className="hover:underline" href={`https://x.com/i/spaces/${space.space_id}`} target="_blank" rel="noreferrer">open on X</a>
            {live ? <span className="pill pill-live">● live</span> : <span className="pill">ended</span>}
          </div>
          {a?.host.handle && <div className="mt-1 text-sm"><HostLine a={a} /></div>}
        </div>
        <div className="flex flex-wrap gap-2">
          {planAllows(ent.plan, "exports") ? (
            <DownloadButton id={id} />
          ) : (
            <Link className="btn" href="/dashboard/billing" title="Download is on the Host plan">Download 🔒</Link>
          )}
          <PostToJumbotron id={id} text={postText} canCard={planAllows(ent.plan, "recap")} />
          <Link className="btn" href={`/dashboard/spaces/${id}/recap`}>Recap pack</Link>
          <Link className="btn" href={`/dashboard/sponsors?spaces=${id}`}>Sponsor report</Link>
          <Link className="btn" href={`/dashboard/compare?ids=${id}`}>Compare</Link>
          <Link className="btn btn-primary" href={`/dashboard/campaigns?space=${id}`}>Make allowlist</Link>
        </div>
      </div>

      <div className="card space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="font-bold">Share</div>
          {space.share_public ? <span className="pill pill-live">on</span> : <span className="pill">off</span>}
          <form action={toggleShare} className="ml-auto">
            <button className={space.share_public ? "btn" : "btn btn-primary"}>{space.share_public ? "Turn sharing off" : "Turn sharing on"}</button>
          </form>
        </div>
        {space.share_public ? (
          <>
            <div className="flex gap-2">
              <input readOnly value={shareUrl} className="input font-mono text-sm" aria-label="Public leaderboard link" />
              <CopyButton text={shareUrl} />
              <a className="btn btn-primary" href={shareUrl} target="_blank" rel="noreferrer">Open</a>
            </div>
            <p className="text-xs muted">
              Anyone with this link sees the leaderboard, emoji totals and a reactions-per-minute timeline (no names on the timeline) — live during the Space, final results after. Turn sharing off and the link stops working.
            </p>
            <div className="pt-2 border-t" style={{ borderColor: "var(--line)" }}>
              {planAllows(ent.plan, "embed") ? (
                <EmbedCode origin={origin} slug={space.share_slug!} />
              ) : (
                <p className="text-xs muted">🔒 Embedding this leaderboard on your own site or stream is on Pro. <Link className="link" href="/dashboard/billing">See plans</Link></p>
              )}
            </div>
          </>
        ) : (
          <p className="text-xs muted">This Space is private — only you can see these stats. New Spaces start this way. Turn sharing on to get a public leaderboard link.</p>
        )}
      </div>

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <div className="card"><div className="label">Reactions</div><div className="stat">{fmtNum(s.total)}</div></div>
        <div className="card"><div className="label">Unique reactors</div><div className="stat">{fmtNum(s.unique)}</div></div>
        <div className="card"><div className="label">Peak listeners</div><div className="stat">{fmtNum(space.peak_listeners)}</div></div>
        <div className="card">
          <div className="label">Top emojis</div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-lg">
            {s.emojis.slice(0, 5).map((e) => (
              <span key={e.emoji}><span className="emoji">{e.emoji}</span><span className="text-sm muted ml-1">{fmtNum(e.n)}</span></span>
            ))}
            {!s.emojis.length && <span className="muted text-sm">—</span>}
          </div>
        </div>
      </div>

      {a && <InsightGrid a={a} total={s.total} unique={s.unique} />}
      {a && <OnStage a={a} />}
      <WhoWasThere
        available={people.available}
        rows={people.rows}
        reactors={s?.leaderboard ?? []}
        listenerTotal={a?.total_live_listeners ?? (space.peak_listeners || null)}
      />

      <PeakTimeline buckets={buckets} occupancy={occupancy} bucketSecs={bucketSecs} peaks={peaks} profileBase="/dashboard/supporters/" />
      {rx.truncated && <p className="text-xs muted -mt-4">Timeline uses the first 200,000 reactions of this Space.</p>}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="card p-0 overflow-x-auto">
          <div className="px-4 pt-4 pb-2 font-bold">Leaderboard</div>
          {!s.leaderboard.length ? (
            <p className="px-4 pb-4 muted text-sm">No reactions yet.</p>
          ) : (
            <table className="tbl">
              <thead><tr><th>#</th><th>Account</th><th>Reactions</th><th>Emojis</th></tr></thead>
              <tbody>
                {s.leaderboard.map((u, i) => (
                  <tr key={u.username}>
                    <td className="muted">{i + 1}</td>
                    <td>
                      <PersonLink user={u.username} name={u.display_name} />
                    </td>
                    <td className="font-bold">{fmtNum(u.total)}</td>
                    <td>
                      <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                        {Object.entries(u.emojis).sort((a, b) => b[1] - a[1]).map(([e, n]) => (
                          <span key={e} className="whitespace-nowrap"><span className="emoji">{e}</span><span className="text-xs muted ml-0.5">{fmtNum(n)}</span></span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {planAllows(ent.plan, "giveaway") ? (
          <GiveawayPanel
            spaceId={id}
            emojis={uniqueEmojis(s.emojis.map((e) => e.emoji))}
            initial={(giveaways ?? []) as Giveaway[]}
            leaderboard={s.leaderboard ?? []}
            hostHandle={a?.host?.handle ?? null}
            cohosts={(a?.cohosts ?? []).map((c) => c.handle)}
            speakers={(a?.speakers ?? []).map((sp) => sp.handle)}
            selfHandle={profile?.x_handle ?? null}
          />
        ) : (
          <UpgradeCard feature="giveaway" compact />
        )}
      </div>
    </div>
  );
}
