import Link from "next/link";
import { PlainPage, CONTACT_EMAIL } from "@/components/SiteFooter";
import { SELLER } from "@/lib/legal";
import { FREE_SPACE_LIMIT, PRICE, TRIAL_DAYS } from "@/lib/billing/plans";

export const metadata = { title: "Terms — Tapped In" };

/** Marks a value the seller still has to fill in (lib/legal.ts). Shown in brackets until then; nothing is invented. */
function Placeholder({ children }: { children: string }) {
  const open = children.includes("[[");
  return open ? <mark style={{ background: "#facc15", color: "#000", padding: "0 .25em", borderRadius: 3 }}>{children}</mark> : <span>{children}</span>;
}

export default function Terms() {
  return (
    <PlainPage>
      <h1 className="font-display text-4xl tracking-tight">Terms of use</h1>
      <p className="muted">Last updated December 15, 2026. Plain English, because you should be able to read it.</p>

      <h2 className="text-lg font-bold pt-2">What Tapped In is</h2>
      <p>
        Tapped In is a Chrome extension and a website for people who host X Spaces. While you have a Space open on x.com in Chrome,
        the extension counts the reactions people send and syncs them to your dashboard. It is not made by or affiliated with X Corp.
      </p>

      <h2 className="text-lg font-bold pt-2">Your account</h2>
      <p>
        You sign in with your X account. Keep your Tapped In extension key private: anyone who has it can add data to your dashboard.
        If you think someone has it, generate a new one under Extension and the old one stops working.
      </p>

      <h2 className="text-lg font-bold pt-2">Plans and payment</h2>
      <ul className="list-disc pl-5 space-y-1">
        <li>Free costs nothing: live emoji totals in the extension and your last {FREE_SPACE_LIMIT} Spaces on the dashboard.</li>
        <li>
          The Tapped In plan is ${PRICE}/month, billed monthly through Stripe. New accounts get {TRIAL_DAYS} days free with no card.
          If you don&apos;t add a card before the trial ends, you go back to Free and nothing is charged.
        </li>
        <li>Promo codes are applied at checkout. A code may cover a set time (for example a year); when it ends you need a card to keep the plan, or you go back to Free.</li>
        <li>Holding at least one HER ERA in a wallet you&apos;ve linked unlocks the plan for as long as it stays in that wallet. Each token unlocks one account at a time.</li>
        <li>
          <b>Cancel any time</b> from Plan &amp; billing → Manage billing. You keep the plan through the end of the period you&apos;ve already paid for, then go back to Free. We don&apos;t charge you again.
        </li>
        <li>
          <b>Refunds:</b> email us within 7 days of a charge and we&apos;ll refund that charge. After 7 days we don&apos;t refund unused time, but if something went wrong on our side, tell us and we&apos;ll make it right.
        </li>
        <li>Going back to Free never deletes your data. Everything comes back when you unlock again.</li>
      </ul>

      <h2 className="text-lg font-bold pt-2">Who you&apos;re dealing with</h2>
      <p>
        Tapped In is sold by <Placeholder>{SELLER.legalName}</Placeholder>, based in <Placeholder>{SELLER.state}</Placeholder>.
        Support and billing questions: <Placeholder>{SELLER.supportEmail}</Placeholder>.
      </p>

      <h2 className="text-lg font-bold pt-2">Using it fairly</h2>
      <p>
        Use Tapped In for Spaces you host or take part in, and follow X&apos;s rules. Reactions in a Space are visible to everyone in
        the room, but we&apos;d still encourage you to tell your listeners you track reactions (for example, in the Space title).
        Don&apos;t use Tapped In to harass anyone, and don&apos;t try to break, overload or get around the service.
      </p>

      <h2 className="text-lg font-bold pt-2">What we can and can&apos;t promise</h2>
      <p>
        Tapped In depends on how x.com works, and X can change that at any time. We work to keep counts accurate, but we can&apos;t
        guarantee every reaction is caught, and X doesn&apos;t share who listens without reacting. The service is provided as is. To
        the extent the law allows, our total liability to you is limited to what you paid us in the last three months.
      </p>

      <h2 className="text-lg font-bold pt-2">Governing law</h2>
      <p>
        These terms are governed by the laws of the State of <Placeholder>{SELLER.state}</Placeholder>, USA, without regard to its conflict-of-law rules.
        Any dispute that can&apos;t be settled by email goes to the courts of that state. Rights you have under consumer law where you live still apply.
      </p>

      <h2 className="text-lg font-bold pt-2">Changes</h2>
      <p>If we change these terms or prices in a way that matters, we&apos;ll say so on the site before it applies to you.</p>

      <h2 className="text-lg font-bold pt-2">Contact</h2>
      <p>
        Questions: <a className="link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. See also our <Link className="link" href="/privacy">privacy policy</Link>.
      </p>
    </PlainPage>
  );
}
