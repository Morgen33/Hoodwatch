import Link from "next/link";
import { PlainPage, CONTACT_EMAIL } from "@/components/SiteFooter";
import { TRIAL_DAYS } from "@/lib/billing/plans";

export const metadata = { title: "Support — Tapped In" };

const HELP: [string, React.ReactNode][] = [
  [
    "The extension isn't counting anything",
    <>Make sure the Space is open and playing on x.com in Chrome on a computer (phones can&apos;t run extensions). Click the Tapped In icon in Chrome&apos;s toolbar: it should say Connected. If it doesn&apos;t, paste your key again from <Link className="link" href="/dashboard/extension">Extension</Link> and reload the x.com tab.</>,
  ],
  [
    "I can only see emoji totals, not the leaderboard",
    <>That&apos;s the Free view. The leaderboard, who reacted, giveaways and Post to Jumbotron come with the full plan (free trial, subscription or one HER ERA). If you already unlocked it, check that the key in the extension is from the same X account, then press &quot;Already upgraded? Check again&quot; in the panel or reload x.com.</>,
  ],
  [
    "Where do promo codes go?",
    <>Open <Link className="link" href="/dashboard/billing#promo">Plan &amp; billing</Link> and type it in Have a promo code? We&apos;ll take you to checkout with the code filled in. You can also type it in &quot;Add promotion code&quot; on Stripe&apos;s checkout page. If someone sent you a link with the code in it, the code is already filled in.</>,
  ],
  [
    "How do I keep the plan after my trial?",
    <>Add a card in <Link className="link" href="/dashboard/billing">Plan &amp; billing</Link> before day {TRIAL_DAYS}. If you don&apos;t, you go back to Free and nothing is charged.</>,
  ],
  [
    "I hold a HER ERA but nothing unlocked",
    <>Link the wallet that holds it in <Link className="link" href="/dashboard/billing">Plan &amp; billing</Link> (it&apos;s a free signature, no transaction). Then generate or re-paste your extension key and reload x.com.</>,
  ],
  [
    "Cancel, or delete my data",
    <>Cancel any time from Plan &amp; billing → Manage billing. To delete your account or have your reactions removed from someone&apos;s dashboard, email us.</>,
  ],
];

export default function Support() {
  return (
    <PlainPage>
      <h1 className="font-display text-4xl tracking-tight">Support</h1>
      <p className="muted">
        Stuck? Most problems are one of the ones below. If yours isn&apos;t, email{" "}
        <a className="link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> with your X handle and what you see, and a real person will answer.
      </p>
      <div className="space-y-2 pt-2">
        {HELP.map(([q, a]) => (
          <details key={q} className="card group">
            <summary className="font-bold cursor-pointer list-none flex items-center justify-between gap-4">
              {q}
              <span className="font-display text-xl group-open:rotate-45 transition-transform" style={{ color: "var(--accent)" }} aria-hidden>+</span>
            </summary>
            <div className="mt-2 muted leading-relaxed">{a}</div>
          </details>
        ))}
      </div>
    </PlainPage>
  );
}
