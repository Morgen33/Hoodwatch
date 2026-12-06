import { getUser } from "@/lib/supabase/server";
import { getEntitlement } from "@/lib/billing/entitlements";
import { getStripe } from "@/lib/billing/stripe";
import { syncSubscription } from "@/lib/billing/sync";
import { CODE_MESSAGES, type CodeProblem } from "@/lib/billing/codes";
import { FREE_SPACE_LIMIT, LIVE_STATUSES as LIVE, PLAN_NAME, PRICE, TRIAL_DAYS } from "@/lib/billing/plans";
import { CodeForm, PlanButton, PortalButton } from "@/components/billing/PlanButton";
import { ConnectExtension } from "@/components/billing/ConnectExtension";
import { LocalTime } from "@/components/LocalTime";
import { HerEraPanel } from "@/components/herera/HerEraPanel";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshHolder } from "@/lib/herera/holder";
import { HER_ERA, HOLD_ACCESS } from "@/lib/herera/config";

export const metadata = { title: "Plan & billing — Tapped In" };

const NOTES: Record<string, string> = {
  success: "You're in. Your free trial has started and nothing has been charged.",
  free: "You're in. Your code covers it, so there's nothing to pay.",
  code: "You're in. Your code covers it, so there's nothing to pay.",
  canceled: "No problem, nothing was charged. Your plan didn't change.",
  already: "You already have a plan. Use Manage billing to switch plans or cancel.",
  not_configured: "Payments aren't switched on yet. Check back soon.",
  error: "Stripe didn't take that. Nothing was charged. Try again in a minute.",
};

const HOST = ["Every Space you've tracked, not just the last 3", "Giveaway picker and recap pack", "Community, Compare, Regulars, Allowlists, CSV exports", "Extension: who reacted, leaderboard, giveaways, Post to Jumbotron"];
const PRO = ["Everything in Host", "Sponsor reports and sponsor tags", "Embeddable live leaderboard"];

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="mt-3 space-y-1.5 text-sm">
      {items.map((i) => (
        <li key={i} className="flex gap-2">
          <span style={{ color: "var(--accent)" }} aria-hidden>✦</span>
          <span>{i}</span>
        </li>
      ))}
    </ul>
  );
}

function PathHeading({ n, title, sub, id }: { n: number; title: string; sub: string; id?: string }) {
  return (
    <div id={id} className="flex gap-3 items-baseline scroll-mt-6">
      <span className="font-display text-3xl leading-none" style={{ color: "var(--accent)" }}>{n}</span>
      <div>
        <h2 className="font-display text-2xl tracking-tight">{title}</h2>
        <p className="text-sm muted mt-0.5">{sub}</p>
      </div>
    </div>
  );
}

export default async function Billing({ searchParams }: PageProps<"/dashboard/billing">) {
  const sp = await searchParams;
  const checkout = typeof sp.checkout === "string" ? sp.checkout : null;
  const sessionId = typeof sp.session_id === "string" ? sp.session_id : null;
  const promo = typeof sp.promo === "string" ? sp.promo.slice(0, 64) : undefined;
  const codeProblem = typeof sp.code === "string" ? sp.code : null;
  const codeError =
    codeProblem === "empty" ? "Type your code first." : codeProblem && codeProblem in CODE_MESSAGES ? CODE_MESSAGES[codeProblem as CodeProblem] : null;

  // Coming back from Checkout: copy the new subscription over right away instead of waiting for the webhook.
  if ((checkout === "success" || checkout === "free") && sessionId) {
    const stripe = getStripe();
    const { user } = await getUser();
    if (stripe && user) {
      try {
        const s = await stripe.checkout.sessions.retrieve(sessionId);
        if (s.client_reference_id === user.id && s.subscription) {
          await syncSubscription(stripe, typeof s.subscription === "string" ? s.subscription : s.subscription.id, user.id);
        }
      } catch (e) {
        console.error("post-checkout sync failed", e instanceof Error ? e.message : e);
      }
    }
  }

  const { supabase, user } = await getUser();
  // Re-check holdings on every billing visit so access drops as soon as they sell, not just on the daily cron.
  if (user && createAdminClient()) {
    await refreshHolder(user.id).catch((e) => console.error("holder refresh failed", e instanceof Error ? e.message : e));
  }

  const [e, { data: profile }] = await Promise.all([
    getEntitlement(),
    user
      ? supabase.from("profiles").select("ingest_token_hash, extension_seen_at").eq("id", user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const note = checkout ? NOTES[checkout] : sp.portal === "none" ? "You don't have a subscription to manage yet." : sp.portal === "error" ? "Couldn't open the billing portal. Try again in a minute." : null;
  const live = LIVE.includes(e.status ?? "");
  const unlocked = e.billedPlan !== "free";
  const justUnlocked = unlocked && (checkout === "success" || checkout === "free" || checkout === "code");
  const price = e.paidPlan === "pro" ? PRICE.pro : PRICE.host;
  const holderOnly = !!e.holderAccess && !live && !e.comped;
  // Host through HER ERA or a Host subscription can still move up. Paying hosts switch in the portal; holders can pay for Pro or hold more.
  const canBuy = !e.comped && !live;

  const why = e.comped ? (
    "On the house. Everything is unlocked and there's nothing to pay."
  ) : holderOnly ? (
    <>Free with your {e.holderAccess!.held} HER ERA, for as long as you hold {e.holderAccess!.plan === "pro" ? `at least ${HOLD_ACCESS.pro}` : `at least ${HOLD_ACCESS.host}`}. No card, nothing to cancel.</>
  ) : e.status === "trialing" && e.trialEnd ? (
    <>
      Free trial until <LocalTime t={e.trialEnd} fmt="date" />. To keep it after that, add a card under Manage billing (${price}/month).
      If you don&apos;t, the trial just ends and you&apos;re back on Free. Nothing is charged without a card.
      {e.cancelAtPeriodEnd ? " You've canceled, so it won't renew." : ""}
    </>
  ) : e.freeCode && live ? (
    "Free with your code. There's nothing to pay, now or later."
  ) : e.status === "active" && e.periodEnd ? (
    <>
      Renews <LocalTime t={e.periodEnd} fmt="date" />
      {e.cancelAtPeriodEnd ? ", but you've canceled, so it ends then." : "."} Manage billing shows exactly what you pay.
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
            <>You&apos;re on <em className="italic" style={{ color: "var(--accent)" }}>{PLAN_NAME[e.billedPlan]}.</em></>
          ) : (
            <>Unlock <em className="italic" style={{ color: "var(--accent)" }}>Tapped In.</em></>
          )}
        </h1>
        {!unlocked && (
          <p className="muted mt-2">
            You&apos;re on Free: live emoji counts and your last {FREE_SPACE_LIMIT} Spaces. There are three ways to unlock the rest. Pick the one that fits you.
          </p>
        )}
      </div>

      {note && <div className="card text-sm" role="status">{note}</div>}

      {unlocked && (
        <div className="card flex flex-wrap items-center gap-4" style={{ borderColor: "color-mix(in srgb, var(--accent) 45%, transparent)" }}>
          <div className="flex-1 min-w-[16rem]">
            <div className="label">Your plan</div>
            <div className="mt-1 font-display text-3xl">
              {PLAN_NAME[e.billedPlan]}
              {e.holderAccess && <span className="pill pill-live ml-2 align-middle">HER ERA</span>}
              {e.comped && <span className="pill pill-live ml-2 align-middle">on the house</span>}
              {e.status === "trialing" && !e.comped && <span className="pill ml-2 align-middle">trial</span>}
            </div>
            {why && <div className="text-sm muted mt-1">{why}</div>}
          </div>
          {e.customerId && (live || !e.comped) && (
            <PortalButton>{live ? "Manage billing" : "Billing history"}</PortalButton>
          )}
        </div>
      )}

      {!e.enforced && <div className="text-xs muted">Heads up: the paywall isn&apos;t switched on yet, so every feature is open for now.</div>}

      {unlocked && user && (
        <ConnectExtension hasKey={!!profile?.ingest_token_hash} seenAt={(profile?.extension_seen_at as string | null) ?? null} highlight={justUnlocked} />
      )}

      {canBuy && (
        <>
          {unlocked && <h2 className="font-display text-2xl tracking-tight pt-2">Want Pro instead?</h2>}

          <section className="space-y-4">
            <PathHeading n={1} title="Pay" sub="Start with a free trial. No card needed to start; add one before the trial ends to keep going. Cancel any time." />
            <div className="grid gap-4 md:grid-cols-2">
              {e.billedPlan !== "host" || !unlocked ? (
                <div className="card flex flex-col">
                  <div className="label">Host</div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-display text-4xl">${PRICE.host}</span>
                    <span className="muted">/month · {TRIAL_DAYS.host} days free</span>
                  </div>
                  <Bullets items={HOST} />
                  <div className="mt-auto pt-5">
                    <PlanButton plan="host" primary>Start Host free for {TRIAL_DAYS.host} days</PlanButton>
                  </div>
                </div>
              ) : null}
              <div className="card flex flex-col">
                <div className="label">Pro</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-display text-4xl">${PRICE.pro}</span>
                  <span className="muted">/month · {TRIAL_DAYS.pro} days free</span>
                </div>
                <Bullets items={PRO} />
                <div className="mt-auto pt-5">
                  <PlanButton plan="pro" primary={unlocked}>Start Pro free for {TRIAL_DAYS.pro} days</PlanButton>
                </div>
              </div>
            </div>
          </section>

          {!unlocked && (
            <section className="space-y-4">
              <PathHeading
                n={2}
                id="code"
                title="I have a code"
                sub="Type it here and press the button. The code decides your plan, so there's nothing else to pick. Free codes need no card."
              />
              <div className="card space-y-3" style={codeError || promo ? { borderColor: codeError ? "var(--hot)" : "var(--accent)" } : undefined}>
                <CodeForm defaultCode={promo} error={codeError} />
                <p className="text-xs muted">Each code works once, for one account. Already on Stripe&apos;s checkout page? You can type it there instead.</p>
              </div>
            </section>
          )}

          <section className="space-y-4">
            <PathHeading
              n={unlocked ? 2 : 3}
              title="I hold HER ERA"
              sub={`Hold ${HOLD_ACCESS.host} and Host is free. Hold ${HOLD_ACCESS.pro} and Pro is free. Link your wallet below; it's a free signature, no gas.`}
            />
            {!e.holderAccess && (
              <p className="text-sm">
                Don&apos;t have one yet? <a className="link" href={HER_ERA.mintUrl} target="_blank" rel="noreferrer">Mint HER ERA ↗</a>
              </p>
            )}
          </section>
        </>
      )}

      {user && (canBuy || e.holderAccess) && <HerEraPanel userId={user.id} holderAccess={e.holderAccess} />}
    </div>
  );
}
