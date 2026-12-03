import { SignInButton } from "@/components/SignInButton";
import { FOUNDING_LIMIT, FREE_SPACE_LIMIT, PRICE, TRIAL_DAYS, type Plan } from "@/lib/billing/plans";
import { FoundingCounter } from "./FoundingCounter";
import { PlanButton } from "./PlanButton";
import { HOLDER_HOST_PRICE, MINT_ACCESS } from "@/lib/herera/config";

type Props = {
  signedIn: boolean;
  foundingLeft: number | null;
  /** The host's current paid plan, if any, to mark the card. */
  current?: Plan;
};

const FREE = [
  "Track Spaces live with the extension",
  `Your last ${FREE_SPACE_LIMIT} Spaces: leaderboards, emoji totals, timeline`,
  "Public share page for a Space",
];
const HOST = [
  "Every Space you've ever tracked",
  "Giveaway picker: random or most-reactions-wins",
  "Recap pack: shareable images and draft posts",
  "Community, Compare, Regulars and supporter profiles",
  "Allowlists and CSV exports",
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

export function PricingCards({ signedIn, foundingLeft, current }: Props) {
  const foundingOpen = foundingLeft !== 0;
  const cta = (plan: "host" | "pro" | "founding", label: string, primary?: boolean) =>
    signedIn ? (
      <PlanButton plan={plan} primary={primary}>{label}</PlanButton>
    ) : (
      <SignInButton next="/dashboard/billing" label={label} />
    );

  return (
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
        <div
          className="mt-5 rounded-xl p-3 text-sm space-y-2"
          style={{ background: "color-mix(in srgb, var(--accent) 10%, transparent)", border: "1px solid color-mix(in srgb, var(--accent) 35%, transparent)" }}
        >
          <div className="font-bold">
            Founding price: ${PRICE.founding}/month, locked in for as long as you stay
          </div>
          <div className="muted">
            <FoundingCounter initial={foundingLeft} total={FOUNDING_LIMIT} />. First {FOUNDING_LIMIT} hosts only.
          </div>
        </div>
        <p className="mt-3 text-xs muted">
          Hold a HER ERA? Host is ${HOLDER_HOST_PRICE}/month for as long as you hold. Mint one and get {MINT_ACCESS.host.days} days free.{" "}
          <a className="link" href="#mint">How minting works</a>
        </p>
        <div className="mt-auto pt-5 space-y-2">
          {foundingOpen && cta("founding", `Claim a founding spot · $${PRICE.founding}/mo`, true)}
          {cta("host", foundingOpen ? `Or Host at $${PRICE.host}/mo` : `Start ${TRIAL_DAYS.host}-day free trial`, !foundingOpen)}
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
          Or mint {MINT_ACCESS.pro.mints} HER ERA and get {MINT_ACCESS.pro.days} days of Pro free. <a className="link" href="#mint">How minting works</a>
        </p>
        <div className="mt-auto pt-6">{cta("pro", `Start ${TRIAL_DAYS.pro}-day free trial`)}</div>
      </div>
    </div>
  );
}
