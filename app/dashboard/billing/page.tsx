import { getUser } from "@/lib/supabase/server";
import { getEntitlement } from "@/lib/billing/entitlements";
import { getStripe } from "@/lib/billing/stripe";
import { finishPayNow, syncSubscription } from "@/lib/billing/sync";
import { CODE_MESSAGES, type CodeProblem } from "@/lib/billing/codes";
import { FREE_FEATURES, FREE_SPACE_LIMIT, LIVE_STATUSES as LIVE, PAID_FEATURES, PRICE, TRIAL_DAYS, TRIAL_SENTENCE } from "@/lib/billing/plans";
import { PlanButton, PortalButton, SubscribeNowButton } from "@/components/billing/PlanButton";
import { ConnectExtension } from "@/components/billing/ConnectExtension";
import { TrialNotice } from "@/components/billing/TrialNotice";
import { LocalTime } from "@/components/LocalTime";
import { HerEraPanel } from "@/components/herera/HerEraPanel";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshHolderIfStale } from "@/lib/herera/holder";
import { HER_ERA, HOLD_TO_UNLOCK } from "@/lib/herera/config";

export const metadata = { title: "Plan & billing — Tapped In" };

const NOTES: Record<string, string> = {
  success: "You're in. Everything is unlocked, and nothing has been charged.",
  paid: "You're subscribed. Your first month is paid, and everything stays unlocked.",
  free: "You're in. Your promo code covers it, so there's nothing to pay.",
  code: "You're in. Your promo code covers it, so there's nothing to pay.",
  canceled: "No problem, nothing was charged. Your plan didn't change.",
  already: "You already have the plan. Use Manage billing to add a card or cancel.",
  not_configured: "Payments aren't switched on yet. Check back soon.",
  error: "Stripe didn't take that. Nothing was charged. Try again in a minute.",
};

function Tick() {
  return <span style={{ color: "var(--accent)" }} aria-hidden>✦</span>;
}

export default async function Billing({ searchParams }: PageProps<"/dashboard/billing">) {
  const sp = await searchParams;
  const checkout = typeof sp.checkout === "string" ? sp.checkout : null;
  const sessionId = typeof sp.session_id === "string" ? sp.session_id : null;
  const promo = typeof sp.promo === "string" ? sp.promo.slice(0, 64) : undefined;
  // Old code links and forms still land here with ?code=<problem>; say what went wrong in plain words.
  const codeProblem = typeof sp.code === "string" ? sp.code : null;
  const codeError = codeProblem && codeProblem in CODE_MESSAGES ? CODE_MESSAGES[codeProblem as CodeProblem] : null;

  // Coming back from Checkout: copy the new subscription over right away instead of waiting for the webhook.
  if ((checkout === "success" || checkout === "free" || checkout === "paid") && sessionId) {
    const stripe = getStripe();
    const { user } = await getUser();
    if (stripe && user) {
      try {
        const s = await stripe.checkout.sessions.retrieve(sessionId);
        if (s.client_reference_id === user.id && s.mode === "subscription" && s.subscription) {
          await syncSubscription(stripe, typeof s.subscription === "string" ? s.subscription : s.subscription.id, user.id);
        }
      } catch (e) {
        console.error("post-checkout sync failed", e instanceof Error ? e.message : e);
      }
    }
  }

  // Back from "Subscribe now" during a trial (a setup-mode Checkout): save the card and end the trial now (the webhook does
  // the same; both are safe). A plain subscribe-now Checkout is a normal subscription and was synced above.
  let payNowFailed = false;
  if (checkout === "paid" && sessionId) {
    const stripe = getStripe();
    const { user } = await getUser();
    if (stripe && user) {
      const r = await finishPayNow(stripe, sessionId, user.id).catch((e) => {
        console.error("pay-now finish failed", e instanceof Error ? e.message : e);
        return { ok: false as const };
      });
      payNowFailed = !r.ok;
    }
  }

  const { supabase, user } = await getUser();
  // Re-check holdings on every billing visit so access drops as soon as they sell, not just on the daily cron.
  if (user && createAdminClient()) {
    await refreshHolderIfStale(user.id).catch((e) => console.error("holder refresh failed", e instanceof Error ? e.message : e));
  }

  const [e, { data: profile }] = await Promise.all([
    getEntitlement(),
    user
      ? supabase.from("profiles").select("ingest_token_hash, extension_seen_at").eq("id", user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const note = payNowFailed
    ? "Stripe didn't finish saving that card. Nothing was charged. Try \"Pay now\" again in a minute."
    : checkout === "paid"
      ? NOTES.paid
      : sp.card === "added"
      ? "Card added. Your plan carries on when the trial or code ends."
      : checkout
        ? NOTES[checkout]
        : sp.portal === "none"
          ? "You don't have a subscription to manage yet."
          : sp.portal === "error"
            ? "Couldn't open the billing portal. Try again in a minute."
            : null;
  const live = LIVE.includes(e.status ?? "");
  const unlocked = e.billedPlan !== "free";
  const justUnlocked = unlocked && (checkout === "success" || checkout === "free" || checkout === "code");
  const holderOnly = !!e.holderAccess && !live && !e.comped;
  // One free trial per person. Anyone who has had a Stripe subscription (even a finished trial) only sees "Subscribe now".
  const trialAvailable = !e.subscriptionId;

  const why = e.comped ? (
    "You have full access, on the house. There's nothing to pay."
  ) : e.freeCode && live ? (
    "You have full access. Your promo code covers it, so there's nothing to pay while it lasts."
  ) : holderOnly ? (
    <>You have full access with your HER ERA, for as long as at least {HOLD_TO_UNLOCK} stays in your linked wallet. No card, nothing to cancel.</>
  ) : e.holderAccess ? (
    <>You have full access with your HER ERA, for as long as at least {HOLD_TO_UNLOCK} stays in your linked wallet.</>
  ) : e.status === "trialing" && e.trialEnd ? (
    <>
      Free trial until <LocalTime t={e.trialEnd} fmt="date" />.
      {e.cancelAtPeriodEnd ? " You've canceled, so it won't carry on after that." : ""}
    </>
  ) : e.status === "active" && e.periodEnd ? (
    <>
      ${PRICE}/month. Renews <LocalTime t={e.periodEnd} fmt="date" />
      {e.cancelAtPeriodEnd ? ", but you've canceled, so it ends then." : "."}
    </>
  ) : e.status === "past_due" ? (
    "Your last payment didn't go through. Update your card under Manage billing to keep your plan."
  ) : null;

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <div className="eyebrow">Plan &amp; billing</div>
        <h1 className="mt-2 font-display text-4xl tracking-tight">
          {unlocked ? (
            <>Everything is <em className="italic" style={{ color: "var(--accent)" }}>unlocked.</em></>
          ) : (
            <>Unlock <em className="italic" style={{ color: "var(--accent)" }}>everything.</em></>
          )}
        </h1>
        {!unlocked && (
          <p className="muted mt-2">
            You&apos;re on Free. There are two ways to get the full plan: subscribe, or hold one HER ERA. Either way you get the same thing.
          </p>
        )}
      </div>

      {note && <div className="card text-sm" role="status">{note}</div>}
      {codeError && <div className="card text-sm" role="alert" style={{ borderColor: "var(--hot)" }}>{codeError}</div>}

      {unlocked && (
        <div className="card flex flex-wrap items-center gap-4" style={{ borderColor: "color-mix(in srgb, var(--accent) 45%, transparent)" }}>
          <div className="flex-1 min-w-[16rem]">
            <div className="label">Your plan</div>
            <div className="mt-1 font-display text-3xl">
              Tapped In
              {e.holderAccess && <span className="pill pill-live ml-2 align-middle">HER ERA</span>}
              {e.comped && <span className="pill pill-live ml-2 align-middle">on the house</span>}
              {e.status === "trialing" && !e.comped && !e.holderAccess && !e.freeCode && <span className="pill ml-2 align-middle">trial</span>}
            </div>
            {why && <div className="text-sm muted mt-1">{why}</div>}
          </div>
          {e.customerId && !e.comped && (live ? <PortalButton>Manage billing</PortalButton> : <PortalButton>Billing history</PortalButton>)}
        </div>
      )}

      {unlocked && <TrialNotice e={e} />}


      {!e.enforced && <div className="text-xs muted">Heads up: the paywall isn&apos;t switched on yet, so every feature is open for now.</div>}

      {unlocked && user && (
        <ConnectExtension hasKey={!!profile?.ingest_token_hash} seenAt={(profile?.extension_seen_at as string | null) ?? null} highlight={justUnlocked} />
      )}

      {!unlocked && (
        <section className="grid gap-4 md:grid-cols-2">
          <div className="card flex flex-col" style={{ borderColor: "var(--accent)" }}>
            <div className="flex items-baseline gap-3">
              <span className="font-display text-3xl leading-none" style={{ color: "var(--accent)" }}>1</span>
              <h2 className="font-display text-2xl tracking-tight">Subscribe</h2>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="font-display text-4xl">${PRICE}</span>
              <span className="muted">/month</span>
            </div>
            <p className="text-sm mt-2">
              {trialAvailable ? TRIAL_SENTENCE : `$${PRICE}/month for everything. Your free trial has been used, so this starts a paid month today.`}
            </p>
            {promo && (
              <p className="text-sm mt-3 rounded-xl px-3 py-2" style={{ background: "var(--panel-2)" }}>
                Your promo code <b className="font-mono">{promo}</b> will be filled in at checkout.
              </p>
            )}
            <div className="mt-auto pt-5 space-y-2">
              {trialAvailable && <PlanButton primary promo={promo}>Start {TRIAL_DAYS} days free</PlanButton>}
              <SubscribeNowButton promo={promo} primary={!trialAvailable}>Subscribe — ${PRICE}/month</SubscribeNowButton>
              <p className="text-xs muted text-center">Got a promo code? Add it at checkout.</p>
            </div>
          </div>
          <div className="card flex flex-col">
            <div className="flex items-baseline gap-3">
              <span className="font-display text-3xl leading-none" style={{ color: "var(--accent)" }}>2</span>
              <h2 className="font-display text-2xl tracking-tight">Hold one HER ERA</h2>
            </div>
            <p className="text-sm mt-3">
              HER ERA is an NFT collection on Ethereum, made for National Web3 Women&apos;s Day. Hold {HOLD_TO_UNLOCK} in a wallet you
              link here and the whole plan is free for as long as you keep it.
            </p>
            <p className="text-sm muted mt-2">Linking is a free signature: no transaction, no gas. You can&apos;t lose anything by linking.</p>
            <div className="mt-auto pt-5 flex flex-wrap gap-2">
              <a className="btn btn-primary" href="#mint">Link my wallet</a>
              <a className="btn" href={HER_ERA.mintUrl} target="_blank" rel="noreferrer">Get a HER ERA ↗</a>
            </div>
          </div>
        </section>
      )}

      <section className="card space-y-5">
        <h2 className="font-display text-2xl tracking-tight">What you get with the full account</h2>
        <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2 text-sm">
          {PAID_FEATURES.map(([t, d]) => (
            <li key={t} className="flex gap-2">
              <Tick />
              <span><b>{t}.</b> <span className="muted">{d}</span></span>
            </li>
          ))}
        </ul>
        <div className="rounded-xl p-4 text-sm" style={{ background: "var(--panel-2)" }}>
          <div className="font-bold">On Free you keep</div>
          <ul className="mt-2 space-y-1.5">
            {FREE_FEATURES.map((f) => (
              <li key={f} className="flex gap-2"><span className="muted" aria-hidden>·</span><span>{f}</span></li>
            ))}
          </ul>
          <p className="muted mt-2">Going back to Free never deletes anything. Spaces older than your last {FREE_SPACE_LIMIT} are kept and come back when you unlock.</p>
        </div>
      </section>

      {user && (!unlocked || e.holderAccess) && <HerEraPanel userId={user.id} holderAccess={e.holderAccess} />}
    </div>
  );
}
