import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/billing/stripe";
import { isAdminHandle } from "@/lib/billing/access";
import { logEvent } from "@/lib/log";

export const metadata = { title: "Admin: Tapped In" };

async function requireAdmin() {
  const { supabase, user } = await getUser();
  if (!user) return null;
  const { data } = await supabase.from("profiles").select("x_handle").eq("id", user.id).maybeSingle();
  return isAdminHandle(data?.x_handle, process.env) ? user : null;
}

/** Switch an account off (no paid plan, no ingest) or back on. Also cancels its Stripe subscription when switching off. */
async function setDisabled(formData: FormData) {
  "use server";
  const admin = await requireAdmin();
  if (!admin) return;
  const handle = String(formData.get("handle") ?? "").trim().replace(/^@/, "").slice(0, 40);
  const on = formData.get("action") === "disable";
  const reason = String(formData.get("reason") ?? "").slice(0, 300) || "trial abuse";
  const db = createAdminClient();
  if (!db || !handle) return;
  const { data } = await db.rpc("admin_set_disabled", { p_handle: handle, p_disabled: on, p_reason: reason });
  if (on) {
    const { data: prof } = await db.from("profiles").select("id").ilike("x_handle", handle).maybeSingle();
    const { data: sub } = prof ? await db.from("subscriptions").select("stripe_subscription_id, comped").eq("user_id", prof.id).maybeSingle() : { data: null };
    const stripe = getStripe();
    if (stripe && sub?.stripe_subscription_id && !sub.comped) {
      await stripe.subscriptions.cancel(sub.stripe_subscription_id as string, { invoice_now: false, prorate: false }).catch(() => null);
      await db.from("subscriptions").update({ status: "canceled", updated_at: new Date().toISOString() }).eq("user_id", prof!.id);
    }
  }
  await logEvent("admin_set_disabled", { by: admin.id, handle, disabled: on, updated: (data as { updated?: number } | null)?.updated ?? 0 });
  revalidatePath("/dashboard/admin");
}

const when = (s: string | null) => (s ? new Date(s).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "");

export default async function AdminPage() {
  if (!(await requireAdmin())) notFound();
  const db = createAdminClient();
  const [disabled, recent, events, errors] = db
    ? await Promise.all([
        db.from("profiles").select("x_handle, disabled_at, disabled_reason").eq("disabled", true).order("disabled_at", { ascending: false }).limit(50),
        db.from("profiles").select("x_handle, created_at, subscriptions(status, trial_end, free_code, comped)").order("created_at", { ascending: false }).limit(25),
        db.from("app_events").select("kind, detail, created_at").order("created_at", { ascending: false }).limit(25),
        db.from("extension_errors").select("kind, message, ext_version, created_at").order("created_at", { ascending: false }).limit(25),
      ])
    : [null, null, null, null];

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <div className="eyebrow">Admin</div>
        <h1 className="font-display text-3xl tracking-tight mt-1">Accounts and health</h1>
        <p className="muted text-sm mt-1">Only the handles in TAPPEDIN_ADMIN_HANDLES can see this page.</p>
      </div>

      <section className="card space-y-3">
        <h2 className="font-bold">Switch an account off or on</h2>
        <p className="text-sm muted">Off means no paid plan and nothing new is saved from its extension. Its data stays. Switching off also cancels its Stripe subscription.</p>
        <form action={setDisabled} className="flex flex-wrap gap-2 items-end">
          <label className="text-sm">X handle<input name="handle" required className="input block" placeholder="somehandle" /></label>
          <label className="text-sm flex-1 min-w-48">Reason<input name="reason" className="input block w-full" placeholder="trial abuse" /></label>
          <button name="action" value="disable" className="btn btn-primary">Switch off</button>
          <button name="action" value="enable" className="btn">Switch back on</button>
        </form>
      </section>

      <section className="card space-y-2">
        <h2 className="font-bold">Switched off ({disabled?.data?.length ?? 0})</h2>
        {(disabled?.data ?? []).map((p) => (
          <div key={p.x_handle} className="text-sm">@{p.x_handle} <span className="muted">· {when(p.disabled_at)} · {p.disabled_reason}</span></div>
        ))}
        {!disabled?.data?.length && <p className="text-sm muted">None.</p>}
      </section>

      <section className="card space-y-2">
        <h2 className="font-bold">Newest accounts</h2>
        <p className="text-xs muted">Look for many new accounts in a short time, or handles that look alike.</p>
        {(recent?.data ?? []).map((p) => {
          const s = (Array.isArray(p.subscriptions) ? p.subscriptions[0] : p.subscriptions) as { status?: string; free_code?: boolean; comped?: boolean } | null;
          return (
            <div key={p.x_handle} className="text-sm">@{p.x_handle} <span className="muted">· joined {when(p.created_at)} · {s?.comped ? "comped" : s?.status ?? "no plan"}{s?.free_code ? " (code)" : ""}</span></div>
          );
        })}
      </section>

      <section className="card space-y-2">
        <h2 className="font-bold">Server events</h2>
        {(events?.data ?? []).map((e, i) => (
          <div key={i} className="text-xs font-mono break-all">{when(e.created_at)} · {e.kind} · {JSON.stringify(e.detail).slice(0, 220)}</div>
        ))}
        {!events?.data?.length && <p className="text-sm muted">Nothing logged.</p>}
      </section>

      <section className="card space-y-2">
        <h2 className="font-bold">Extension errors</h2>
        {(errors?.data ?? []).map((e, i) => (
          <div key={i} className="text-xs font-mono break-all">{when(e.created_at)} · v{e.ext_version} · {e.kind} · {e.message}</div>
        ))}
        {!errors?.data?.length && <p className="text-sm muted">Nothing reported.</p>}
      </section>
    </div>
  );
}
