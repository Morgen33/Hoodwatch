import Link from "next/link";
import { getUser } from "@/lib/supabase/server";
import { fmtNum } from "@/lib/format";
import { LocalTime } from "@/components/LocalTime";
import { isLive } from "@/lib/live";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { findEmptySpaces } from "@/lib/empty-spaces";
import { RemoveEmptyButton } from "./RemoveEmptyButton";
import { getEntitlement } from "@/lib/billing/entitlements";
import { planAllows } from "@/lib/billing/plans";
import { TrialNotice } from "@/components/billing/TrialNotice";
import { FirstRunCard } from "@/components/billing/FirstRunCard";
import { FREE_SPACE_LIMIT } from "@/lib/billing/plans";

const LIST_LIMIT = 100;

// Header numbers come from the whole account, never from the visible page of rows.
async function totals(supabase: Awaited<ReturnType<typeof getUser>>["supabase"]) {
  const { count: spaceCount } = await supabase.from("spaces").select("*", { count: "exact", head: true });
  let reactions = 0;
  for (let from = 0; from < (spaceCount ?? 0); from += 1000) {
    const { data } = await supabase.from("spaces").select("total_reactions").order("started_at", { ascending: false }).range(from, from + 999);
    for (const r of data ?? []) reactions += Number(r.total_reactions) || 0;
  }
  // The reactions table itself is the source of truth; if the cached per-Space counters ever lag behind it, use the real count.
  const { count: rows } = await supabase.from("reactions").select("id", { count: "exact", head: true });
  return { spaceCount: spaceCount ?? 0, reactions: Math.max(reactions, rows ?? 0) };
}

export default async function Dashboard({ searchParams }: PageProps<"/dashboard">) {
  const { supabase, user } = await getUser();
  const sp = await searchParams;
  const showAll = sp.all === "1";
  const removed = typeof sp.removed === "string" ? Number(sp.removed) : null;
  const cleanupError = typeof sp.cleanup_error === "string" ? sp.cleanup_error : null;
  // Free plan: the latest few Spaces only. Everything stays in the database and comes back on upgrade.
  const ent = await getEntitlement();
  const fullHistory = planAllows(ent.plan, "history");

  const [{ data: spaces }, { data: profile }, { count: regularsCount }, t, empty] = await Promise.all([
    supabase
      .from("spaces")
      .select("id, space_id, title, started_at, ended_at, last_activity_at, peak_listeners, total_reactions")
      .order("started_at", { ascending: false })
      .limit(!fullHistory ? FREE_SPACE_LIMIT : showAll ? 1000 : LIST_LIMIT),
    supabase.from("profiles").select("ingest_token_hash").eq("id", user!.id).single(),
    supabase.from("regulars").select("*", { count: "exact", head: true }),
    totals(supabase),
    findEmptySpaces(supabase),
  ]);

  const hasKey = !!profile?.ingest_token_hash;

  async function removeEmpty() {
    "use server";
    const { supabase } = await getUser();
    const targets = (await findEmptySpaces(supabase)).map((e) => e.id);
    let deleted = 0;
    let error: string | null = null;
    for (let i = 0; i < targets.length && !error; i += 50) {
      const chunk = targets.slice(i, i + 50);
      const { data, error: err } = await supabase.from("spaces").delete().in("id", chunk).select("id");
      if (err) error = err.code === "23503" ? "These Spaces still have linked rows that block deleting them." : err.message;
      else deleted += data?.length ?? 0;
    }
    if (!error && targets.length && deleted < targets.length) error = "rls";
    revalidatePath("/dashboard");
    redirect(`/dashboard?removed=${deleted}${error ? `&cleanup_error=${encodeURIComponent(error)}` : ""}`);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Your Spaces</h1>
          <p className="muted mt-1">Every Space you&apos;ve tracked with the extension.</p>
        </div>
        {empty.length > 0 && <RemoveEmptyButton count={empty.length} action={removeEmpty} />}
      </div>

      {ent.billedPlan === "free" && ent.enforced && <FirstRunCard hasKey={hasKey} trialAvailable={!ent.subscriptionId} />}
      {ent.billedPlan !== "free" && <TrialNotice e={ent} showLink />}

      {removed != null && !cleanupError && (
        <div className="card text-sm">Removed {fmtNum(removed)} empty Space{removed === 1 ? "" : "s"}.</div>
      )}
      {cleanupError === "rls" && (
        <div className="card text-sm space-y-1">
          <div className="font-bold">Your database doesn&apos;t allow deleting Spaces yet.</div>
          <div className="muted">Run <code>supabase/migrations/20261203100000_spaces_owner_delete.sql</code> once in the Supabase SQL editor (it only lets you delete your own Spaces), then try again.</div>
        </div>
      )}
      {cleanupError && cleanupError !== "rls" && (
        <div className="card text-sm">Couldn&apos;t remove them: {cleanupError}{removed ? ` (${removed} removed before that.)` : ""}</div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card"><div className="label">Spaces tracked</div><div className="stat">{fmtNum(t.spaceCount)}</div></div>
        <div className="card"><div className="label">Reactions logged</div><div className="stat">{fmtNum(t.reactions)}</div></div>
        <div className="card"><div className="label">Unique reactors</div><div className="stat">{fmtNum(regularsCount ?? 0)}</div></div>
      </div>

      {!spaces?.length ? (
        <div className="card">
          <h2 className="font-bold text-lg">No Spaces yet — let&apos;s get you set up</h2>
          <ol className="mt-3 space-y-2 text-sm">
            <li>1. <Link className="link" href="/dashboard/extension">Download the extension and load it in Chrome</Link></li>
            <li>{hasKey ? "✅" : "2."} Get your key on the <Link className="link" href="/dashboard/extension">Extension</Link> page and paste it into the extension</li>
            <li>3. Open any Space on x.com in Chrome. It shows up here live.</li>
          </ol>
        </div>
      ) : (
        <div className="card p-0 overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr><th>Space</th><th>Date</th><th>Reactions</th><th>Peak listeners</th><th></th></tr>
            </thead>
            <tbody>
              {spaces.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link className="font-semibold hover:underline" href={`/dashboard/spaces/${s.id}`}>
                      {s.title || `Space ${s.space_id}`}
                    </Link>
                    {s.total_reactions === 0 && !s.peak_listeners && (
                      <span className="pill ml-2" title="Nothing was captured for this Space. Older extension versions could create a row for a Space you only saw in your timeline.">no data</span>
                    )}
                  </td>
                  <td className="muted"><LocalTime t={s.started_at} /></td>
                  <td>{fmtNum(s.total_reactions)}</td>
                  <td>{fmtNum(s.peak_listeners)}</td>
                  <td>{isLive(s.ended_at, s.last_activity_at) ? <span className="pill pill-live">● live</span> : <span className="pill">ended</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!fullHistory && t.spaceCount > spaces.length && (
            <div className="p-3 text-sm muted">
              Free shows your latest {FREE_SPACE_LIMIT} Spaces. The other {fmtNum(t.spaceCount - spaces.length)} are saved and waiting.{" "}
              <Link className="link" href="/dashboard/billing">Unlock your full history</Link>
            </div>
          )}
          {fullHistory && t.spaceCount > spaces.length && (
            <div className="p-3 text-sm muted">Showing the latest {fmtNum(spaces.length)} of {fmtNum(t.spaceCount)} Spaces. <a className="link" href="?all=1">Show all</a></div>
          )}
        </div>
      )}
    </div>
  );
}
