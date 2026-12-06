import { SignInButton } from "@/components/SignInButton";
import { FREE_SPACE_LIMIT, PRICE, TRIAL_DAYS, type Plan } from "@/lib/billing/plans";
import { PlanButton } from "./PlanButton";
import { HOLD_ACCESS } from "@/lib/herera/config";

type Props = {
  signedIn: boolean;
  /** The host's current paid plan, if any, to mark the card. */
  current?: Plan;
  /** A code from a ?promo= link. Codes are redeemed on the billing page, so this just points there. */
  promo?: string;
};

const FREE = [
  "Live emoji counts in the extension, synced to your dashboard",
  `Your last ${FREE_SPACE_LIMIT} Spaces: leaderboards, emoji totals, timeline`,
  "Public share page for a Space",
];
const HOST = [
  "Every Space you've ever tracked",
  "Giveaway picker: random or most-reactions-wins",
  "Recap pack: shareable images and draft posts",
  "Community, Compare, Regulars and supporter profiles",
  "Allowlists and CSV exports",
  "In the extension: who reacted, the leaderboard, the giveaway picker and Post to Jumbotron",
];
const PRO = [
  "Everything in Host",
  "Sponsor reports with PDF and CSV",
  "Sponsor tags that follow you across Spaces",
  "Embeddable live leaderboard for your site or stream",
];

function List({ items }: { items: string[] }) {
  return (
    <ul className="mt-4 space-y-2 text-sm">
      {items.map((i) => (
        <li key={i} className="flex gap-2">
          <span style={{ color: "var(--accent)" }} aria-hidden>✦</span>
          <span>{i}</span>
        </li>
      ))}
    </ul>
  );
}

export function PricingCards({ signedIn, current, promo }: Props) {
  const cta = (plan: "host" | "pro", label: string, primary?: boolean) =>
    signedIn ? (
      <PlanButton plan={plan} primary={primary}>{label}</PlanButton>
    ) : (
      <SignInButton next="/dashboard/billing" label={label} />
    );

  const codeHref = `/dashboard/billing${promo ? `?promo=${encodeURIComponent(promo)}` : ""}#code`;

  return (
    <div className="space-y-4">
    {promo && (
      <div className="card text-sm flex flex-wrap items-center gap-3">
        <span>You have a code: <b className="font-mono">{promo}</b>. It picks the plan for you, so skip the buttons below.</span>
        {signedIn ? (
          <a className="btn btn-primary ml-auto" href={codeHref}>Use my code</a>
        ) : (
          <span className="ml-auto"><SignInButton next={codeHref} label="Sign in with X to use it" /></span>
        )}
      </div>
    )}
    <div className="grid gap-4 lg:grid-cols-3 items-stretch">
      <div className="card flex flex-col">
        <div className="label">Free</div>
        <div className="mt-2 font-display text-5xl">$0</div>
        <p className="text-sm muted mt-1">Kick the tires. Also where you land if a trial ends without a plan.</p>
        <List items={FREE} />
        <div className="mt-auto pt-6">
          {signedIn ? (
            <div className="text-sm muted text-center">{current === "free" ? "You're here now" : "Included with every account"}</div>
          ) : (
            <SignInButton next="/dashboard" label="Start free with X" />
          )}
        </div>
      </div>

      <div className="card flex flex-col relative" style={{ borderColor: "var(--accent)" }}>
        <div className="flex items-center gap-2">
          <div className="label">Host</div>
          {current === "host" && <span className="pill pill-live">your plan</span>}
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-display text-5xl">${PRICE.host}</span>
          <span className="muted">/month</span>
        </div>
        <p className="text-sm muted mt-1">For anyone running Spaces regularly and giving stuff away.</p>
        <List items={HOST} />
        <p className="mt-3 text-xs muted">
          Or hold {HOLD_ACCESS.host} HER ERA and Host is free, for as long as you hold it.{" "}
          <a className="link" href="#mint">How holding works</a>
        </p>
        <div className="mt-auto pt-5">
          {cta("host", `Start ${TRIAL_DAYS.host}-day free trial`, true)}
        </div>
      </div>

      <div className="card flex flex-col">
        <div className="flex items-center gap-2">
          <div className="label">Pro</div>
          {current === "pro" && <span className="pill pill-live">your plan</span>}
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-display text-5xl">${PRICE.pro}</span>
          <span className="muted">/month</span>
        </div>
        <p className="text-sm muted mt-1">For hosts with sponsors who want receipts. One deal covers the year.</p>
        <List items={PRO} />
        <p className="mt-3 text-xs muted">
          Or hold {HOLD_ACCESS.pro} HER ERA and Pro is free, for as long as you hold them. <a className="link" href="#mint">How holding works</a>
        </p>
        <div className="mt-auto pt-6">{cta("pro", `Start ${TRIAL_DAYS.pro}-day free trial`)}</div>
      </div>
    </div>
    </div>
  );
}
