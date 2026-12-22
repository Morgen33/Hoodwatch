import { SignInButton } from "@/components/SignInButton";
import { FREE_FEATURES, PAID_FEATURES, PRICE, TRIAL_DAYS, TRIAL_SENTENCE } from "@/lib/billing/plans";
import { HOLD_TO_UNLOCK } from "@/lib/herera/config";
import { PlanButton, SubscribeNowButton } from "./PlanButton";
import { getEntitlement } from "@/lib/billing/entitlements";

type Props = {
  signedIn: boolean;
  /** True when the signed-in person already has the full plan. */
  unlocked?: boolean;
  /** A promo code from a ?promo= link. It is put on Stripe Checkout for them. */
  promo?: string;
};

const checkoutHref = (promo?: string) => `/api/billing/checkout${promo ? `?promo=${encodeURIComponent(promo)}` : ""}`;

function Tick() {
  return <span style={{ color: "var(--accent)" }} aria-hidden>✦</span>;
}

/** Free next to the full plan, with every paid feature spelled out. Used on the landing page. */
export async function PricingCards({ signedIn, unlocked, promo }: Props) {
  const trialLabel = `Start ${TRIAL_DAYS} days free`;
  // One free trial per person: if they've had a subscription before, the trial button would quietly open a paid checkout,
  // so show only "Subscribe now" instead.
  const trialAvailable = signedIn ? !(await getEntitlement()).subscriptionId : true;
  const startTrial = signedIn ? (
    <PlanButton primary promo={promo}>{trialLabel}</PlanButton>
  ) : (
    // Signing in carries straight on to Stripe Checkout, so this button really does start the trial.
    <SignInButton next={checkoutHref(promo)} label={`Sign in with X and start ${TRIAL_DAYS} days free`} />
  );
  const subscribeNow = signedIn ? (
    <SubscribeNowButton promo={promo} primary={!trialAvailable}>{trialAvailable ? "Or subscribe" : "Subscribe"} now — ${PRICE}/month</SubscribeNowButton>
  ) : (
    <SignInButton next={`${checkoutHref(promo)}${promo ? "&" : "?"}mode=now`} label={`${trialAvailable ? "Or subscribe" : "Sign in with X and subscribe"} now — $${PRICE}/month`} primary={false} />
  );

  return (
    <div className="space-y-4">
      {promo && (
        <div className="card text-sm flex flex-wrap items-center gap-3" style={{ borderColor: "var(--accent)" }}>
          <span>
            Your promo code <b className="font-mono">{promo}</b> will be filled in for you at checkout.
          </span>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr] items-stretch">
        <div className="card flex flex-col">
          <div className="label">Free</div>
          <div className="mt-2 font-display text-5xl">$0</div>
          <p className="text-sm muted mt-1">Try it on a real Space. Also where you land if a trial ends without a card.</p>
          <ul className="mt-4 space-y-2 text-sm">
            {FREE_FEATURES.map((f) => (
              <li key={f} className="flex gap-2"><Tick /><span>{f}</span></li>
            ))}
          </ul>
          <p className="mt-4 text-xs muted">
            Free doesn&apos;t include the leaderboard, who-reacted feed or giveaways in the extension. Those are on the full plan.
          </p>
          <div className="mt-auto pt-6">
            {signedIn ? (
              <div className="text-sm muted text-center">{unlocked ? "Included with your plan" : "You're on Free now"}</div>
            ) : (
              <SignInButton next="/dashboard" label="Start on Free" primary={false} />
            )}
          </div>
        </div>

        <div className="card flex flex-col" style={{ borderColor: "var(--accent)" }}>
          <div className="flex items-center gap-2">
            <div className="label">Tapped In · everything included</div>
            {unlocked && <span className="pill pill-live">your plan</span>}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-display text-5xl">${PRICE}</span>
            <span className="muted">/month</span>
          </div>
          <p className="text-sm mt-1">{TRIAL_SENTENCE}</p>
          <h3 className="mt-5 font-display text-xl">What you get with the full account</h3>
          <ul className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 text-sm">
            {PAID_FEATURES.map(([t, d]) => (
              <li key={t} className="flex gap-2">
                <Tick />
                <span><b>{t}.</b> <span className="muted">{d}</span></span>
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-6 space-y-3">
            {!unlocked && trialAvailable && startTrial}
            {!unlocked && subscribeNow}
            <p className="text-xs muted text-center">
              Got a code? Enter it on your Plan &amp; billing page. Or <a className="link" href="#mint">hold {HOLD_TO_UNLOCK} HER ERA</a> and all of this is free.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
