import Link from "next/link";
import { SignInButton } from "@/components/SignInButton";
import { getUser } from "@/lib/supabase/server";
import { foundingSpotsLeft } from "@/lib/billing/stripe";
import { PricingCards } from "@/components/billing/PricingCards";
import { FOUNDING_LIMIT, FREE_SPACE_LIMIT, PRICE, TRIAL_DAYS } from "@/lib/billing/plans";

// The 10 reactions X Spaces actually offers. Nothing else exists in a Space, so nothing else appears here.
const REACTIONS = ["😂", "😲", "😢", "💜", "💯", "👏", "✊", "👍", "👎", "👋"];

const FEATURES: [string, string, string][] = [
  ["💯", "Reaction counts, by person", "Every reaction in your Space, tied to the account that sent it. Totals per emoji, a live leaderboard, and a minute-by-minute timeline so you can see exactly when the room woke up."],
  ["💜", "Your top supporters", "The people who show up and react every week stop being a vibe and become a list. See who's new, who keeps coming back, and who quietly disappeared."],
  ["👏", "Giveaways that hold up", "Pick a random winner from everyone who reacted, or let the person who sent the most of one emoji win. Reroll, exclude your co-hosts, copy the handle, done."],
  ["👋", "Recaps you can post", "A recap pack after every Space: shareable images and draft posts thanking your top reactors. You review it and post it yourself. We never post for you."],
  ["✊", "Proof for sponsors", "Tag a sponsor's emoji and get a report of who reacted with it, how often, and across which Spaces. Export it as PDF or CSV and send it with your invoice."],
];

const FAQ: [string, React.ReactNode][] = [
  [
    "Does it see everyone who's listening?",
    <>No, and nothing can. X doesn&apos;t share who&apos;s in the audience. Tapped In counts the people who <b>react</b>, by account, and records X&apos;s own listener count so you can see the peak. Someone who listens the whole time without reacting won&apos;t show up on your leaderboard. That&apos;s also why it&apos;s worth telling your room to react.</>,
  ],
  [
    "Do my listeners need to install anything?",
    "No. Only you do. The extension runs in your Chrome while you're in the Space, and your listeners just react like they normally would.",
  ],
  [
    "Do I have to keep the Space open?",
    "Yes. Have the Space playing on x.com in Chrome while it runs. The extension counts reactions as your browser receives them, so if you're not in the room, nothing gets counted.",
  ],
  [
    "Are the free trials actually free?",
    `Yes. Host gets ${TRIAL_DAYS.host} free days and Pro gets ${TRIAL_DAYS.pro}. You add a card at checkout, and nothing is charged until the trial ends. Cancel before then from Plan & billing and you pay nothing. We'd rather you try it on a couple of real Spaces than guess.`,
  ],
  [
    "What happens if I cancel or my trial ends?",
    `You drop to Free. Nothing gets deleted: you can still track Spaces live and see your last ${FREE_SPACE_LIMIT}, and everything else comes back the moment you pick a plan again.`,
  ],
  [
    "How does the founding price work?",
    `The first ${FOUNDING_LIMIT} hosts to subscribe get Host for $${PRICE.founding}/month instead of $${PRICE.host}, for as long as they stay subscribed. It's our thank-you for showing up early. If you cancel, the spot is gone, and once all ${FOUNDING_LIMIT} are claimed it's closed for good.`,
  ],
  [
    "Is it okay to track reactions?",
    "Reactions in a Space are visible to everyone in the room. Tapped In just writes them down for the host. We'd still be upfront about it: something like \"we track reactions for giveaways\" in your Space title goes a long way.",
  ],
  [
    "Which browsers does it work in?",
    "Chrome on a computer. Other Chromium browsers like Brave and Edge usually work too. It doesn't run on phones, because mobile browsers don't support extensions.",
  ],
];

export default async function Home({ searchParams }: PageProps<"/">) {
  const [{ user }, foundingLeft, sp] = await Promise.all([getUser(), foundingSpotsLeft(), searchParams]);
  const signedIn = !!user;

  return (
    <main className="flex-1">
      <header className="mx-auto max-w-5xl px-5 h-16 flex items-center gap-6">
        <Link href="/" className="font-black tracking-tight text-lg">
          tapped<span style={{ color: "var(--accent)" }}>in</span>
        </Link>
        <nav className="hidden sm:flex gap-5 text-sm muted">
          <a href="#what" className="hover:text-white">What it does</a>
          <a href="#install" className="hover:text-white">Install</a>
          <a href="#pricing" className="hover:text-white">Pricing</a>
          <a href="#faq" className="hover:text-white">FAQ</a>
        </nav>
        <div className="ml-auto">
          {signedIn ? (
            <Link className="btn" href="/dashboard">Open dashboard</Link>
          ) : (
            <SignInButton label="Sign in" />
          )}
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-5 pt-14 pb-14">
        <div className="pill pill-live mb-6">● for people who host X Spaces</div>
        <h1 className="text-5xl sm:text-6xl font-black tracking-tight leading-[1.02] max-w-3xl">
          Find out who&apos;s actually <span style={{ color: "var(--accent)" }}>tapped in.</span>
        </h1>
        <p className="mt-5 max-w-2xl text-lg muted">
          Tapped In is a Chrome extension and dashboard that counts every reaction in your X Spaces, by account. So you know
          who your real supporters are, can run giveaways people trust, and have actual numbers when a sponsor asks how it went.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {signedIn ? (
            <Link className="btn btn-primary" href="/dashboard">Open your dashboard</Link>
          ) : (
            <SignInButton label="Start free with X" />
          )}
          <a href="#install" className="btn">Install the extension</a>
          <a href="#pricing" className="btn btn-ghost">Pricing</a>
        </div>
        {sp.error && <p className="mt-4 text-sm" style={{ color: "var(--hot)" }}>Sign in didn&apos;t go through. Try again?</p>}
        {sp.signin && !signedIn && <p className="mt-4 text-sm" style={{ color: "var(--hot)" }}>Sign in with X first, then pick your plan.</p>}
        <div className="mt-10 flex flex-wrap gap-2" aria-label="The reactions Tapped In counts">
          {REACTIONS.map((e) => (
            <span key={e} className="emoji text-2xl rounded-xl px-2.5 py-1.5" style={{ background: "var(--panel)", border: "1px solid var(--line)" }}>{e}</span>
          ))}
        </div>
        <p className="mt-2 text-xs muted">All ten reactions X Spaces gives your listeners. Tapped In counts every one.</p>
      </section>

      <section id="what" className="mx-auto max-w-5xl px-5 pb-16 scroll-mt-6">
        <h2 className="text-2xl font-bold">What it does</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([icon, title, body]) => (
            <div key={title} className="card">
              <div className="text-2xl emoji">{icon}</div>
              <h3 className="mt-2 font-bold">{title}</h3>
              <p className="mt-1 text-sm muted">{body}</p>
            </div>
          ))}
          <div className="card" style={{ background: "transparent", borderStyle: "dashed" }}>
            <h3 className="font-bold">What it doesn&apos;t do</h3>
            <p className="mt-1 text-sm muted">
              It can&apos;t tell you who listened without reacting, because X doesn&apos;t share that. It doesn&apos;t post
              anything to X. And it doesn&apos;t make up numbers to make your Space look bigger.
            </p>
          </div>
        </div>
      </section>

      <section id="install" className="mx-auto max-w-5xl px-5 pb-16 scroll-mt-6">
        <div className="card grid gap-6 md:grid-cols-[1.2fr_1fr] items-center">
          <div>
            <h2 className="text-2xl font-bold">Set up takes about two minutes</h2>
            <ol className="mt-4 space-y-3 text-sm">
              <li><b>1. Sign in with X.</b> <span className="muted">Your dashboard is tied to your X account.</span></li>
              <li><b>2. Install the extension.</b> <span className="muted">Add it to Chrome and paste in your Tapped In key once.</span></li>
              <li><b>3. Open your Space on x.com.</b> <span className="muted">Reactions land on your dashboard live while you talk.</span></li>
            </ol>
          </div>
          <div className="space-y-3">
            {signedIn ? (
              <Link className="btn btn-primary w-full justify-center" href="/dashboard/extension">Install the extension</Link>
            ) : (
              <SignInButton next="/dashboard/extension" label="Sign in and install" />
            )}
            <a className="btn w-full justify-center" href="/tappedin-extension.zip" download>Download the extension (.zip)</a>
            <p className="text-xs muted">
              Chrome on a computer. The dashboard walks you through loading it and gives you your key.
            </p>
          </div>
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-5xl px-5 pb-16 scroll-mt-6">
        <h2 className="text-2xl font-bold">Pricing</h2>
        <p className="mt-1 muted">
          Start free. Host comes with {TRIAL_DAYS.host} free days, Pro with {TRIAL_DAYS.pro}, and you can cancel in two clicks.
        </p>
        <div className="mt-6">
          <PricingCards signedIn={signedIn} foundingLeft={foundingLeft} />
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-3xl px-5 pb-24 scroll-mt-6">
        <h2 className="text-2xl font-bold">Honest answers</h2>
        <div className="mt-4 space-y-2">
          {FAQ.map(([q, a]) => (
            <details key={q} className="card group">
              <summary className="font-bold cursor-pointer list-none flex items-center justify-between gap-4">
                {q}
                <span className="muted group-open:rotate-45 transition-transform" aria-hidden>+</span>
              </summary>
              <div className="mt-2 text-sm muted leading-relaxed">{a}</div>
            </details>
          ))}
        </div>
      </section>

      <footer className="border-t" style={{ borderColor: "var(--line)" }}>
        <div className="mx-auto max-w-5xl px-5 py-6 flex flex-wrap gap-4 text-xs muted">
          <span>Tapped In</span>
          <a className="hover:underline" href="/privacy">Privacy</a>
          <a className="hover:underline" href="#pricing">Pricing</a>
          <span className="ml-auto">Not affiliated with X Corp.</span>
        </div>
      </footer>
    </main>
  );
}
