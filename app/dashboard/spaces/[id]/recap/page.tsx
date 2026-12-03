import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { fmtNum } from "@/lib/format";
import { fmtDuration, loadRecap } from "@/lib/recap";
import { RecapPack } from "./RecapPack";
import { lockedFor } from "@/components/billing/Gate";

export const metadata = { title: "Recap pack — Tapped In" };

export default async function RecapPage({ params }: PageProps<"/dashboard/spaces/[id]/recap">) {
  const locked = await lockedFor("recap");
  if (locked) return locked;
  const { id } = await params;
  const r = await loadRecap(id);
  if (!r) notFound();
  const { space, s } = r;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const peak = r.peaks[0];
  const pb = peak ? r.buckets.find((b) => b.t === peak.t) : null;

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/dashboard/spaces/${id}`} className="text-sm muted hover:underline">← {space.title || "Space"}</Link>
        <h1 className="mt-1 text-3xl font-black tracking-tight">Recap pack</h1>
        <p className="muted mt-1">
          Images and ready-to-edit posts for after the Space. Nothing is posted for you: download, copy, and post from your own account.
        </p>
        <p className="text-sm muted mt-1">
          {fmtNum(s.total)} reactions · {fmtNum(s.unique)} reactors
          {space.peak_listeners > 0 && <> · {fmtNum(space.peak_listeners)} peak listeners</>}
          {fmtDuration(r.minutes) && <> · {fmtDuration(r.minutes)}</>}
        </p>
      </div>
      <RecapPack
        id={id}
        title={space.title}
        host={r.host}
        total={s.total}
        unique={s.unique}
        listeners={space.peak_listeners}
        minutes={r.minutes}
        top={s.leaderboard.slice(0, 10).map((u) => ({ user: u.username, n: u.total }))}
        emojis={s.emojis.slice(0, 5)}
        peak={peak ? { t: peak.t, n: peak.n, lift: peak.lift, emoji: pb?.emojis[0]?.emoji ?? null } : null}
        per={r.bucketSecs >= 120 ? `${Math.round(r.bucketSecs / 60)} minutes` : "minute"}
        shareUrl={space.share_public && space.share_slug ? `${origin}/s/${space.share_slug}` : null}
        spaceUrl={`https://x.com/i/spaces/${space.space_id}`}
      />
    </div>
  );
}
