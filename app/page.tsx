import Link from "next/link";
import { SignInButton } from "@/components/SignInButton";
import { getUser } from "@/lib/supabase/server";
import { PricingCards } from "@/components/billing/PricingCards";
import { FREE_SPACE_LIMIT, PRICE, TRIAL_DAYS, TRIAL_SENTENCE } from "@/lib/billing/plans";
import { getEntitlement } from "@/lib/billing/entitlements";
import { SiteFooter } from "@/components/SiteFooter";
import { Wordmark } from "@/components/Wordmark";
import { MintSection } from "@/components/herera/MintSection";
import { mintedCount } from "@/lib/herera/chain";
import { HER_ERA, HOLD_TO_UNLOCK, NW3WD } from "@/lib/herera/config";

// The 10 reactions X Spaces actually offers. Nothing else exists in a Space, so nothing else appears here.
const REACTIONS = ["😂", "😲", "😢", "💜", "💯", "👏", "✊", "👍", "👎", "👋"];

const FEATURES: [string, string, string][] = [
  ["💯", "Reaction counts, by person", "Every reaction in your Space, tied to the account that sent it. Totals per emoji, a leaderboard, and a minute-by-minute timeline so you can see exactly when the room woke up."],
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
    "What's the difference between Free and the full plan?",
    `Free shows live emoji totals in the extension and keeps your last ${FREE_SPACE_LIMIT} Spaces on your dashboard, with their leaderboards. The full plan adds the live leaderboard and who-reacted feed inside the extension, giveaways, Post to Jumbotron, your whole history, recaps, regulars, allowlists, sponsor reports and the embeddable leaderboard. There's one plan, so there's nothing else to choose.`,
  ],
  [
    "Is the free trial actually free?",
    `Yes. ${TRIAL_SENTENCE} Your dashboard shows how many days are left and has an "Add a card" button.`,
  ],
  [
    "Where do promo codes go?",
    "Open Plan & billing and type it in Have a promo code? We'll take you to checkout with the code filled in. You can also type it in \"Add promotion code\" on Stripe's checkout page. If someone sent you a link with the code in it, it's already filled in.",
  ],
  [
    "What happens if I cancel or my trial ends?",
    `You go back to Free. Nothing gets deleted: the extension still shows live emoji totals and syncs to your dashboard, you can see your last ${FREE_SPACE_LIMIT} Spaces, and everything else comes back as soon as you unlock again.`,
  ],
  [
    "What is HER ERA, and how does it unlock Tapped In?",
    <>HER ERA is an NFT collection on Ethereum: {HER_ERA.maxSupply.toLocaleString("en-US")} portraits by LN, made for {NW3WD.name}. <a className="link" href={HER_ERA.mintUrl} target="_blank" rel="noreferrer">Mint</a> or buy one, then link that wallet in Plan &amp; billing by signing a free message (no transaction, no gas). Hold {HOLD_TO_UNLOCK} and the whole plan is free for as long as it stays in your wallet. If you sell or move it, the access goes with it. Each token unlocks one account at a time. Minted or bought, it counts the same, and we check daily.</>,
  ],
  [
    "Do I need crypto to use Tapped In?",
    "No. It's presented by National Web3 Women's Day and works for anyone who hosts X Spaces. You don't need an NFT, a wallet or crypto. Paying by card gets you exactly the same thing.",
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

/** Where sign-in may carry on to after X, from a ?next= the checkout route adds. Only our own billing and dashboard paths. */
function safeNext(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  return /^\/(api\/billing\/checkout|dashboard)(\/|\?|$)/.test(v) && !v.startsWith("//") ? v : undefined;
}

const NAV: [string, string][] = [
  ["#what", "What it does"],
  ["#pricing", "Pricing"],
  ["#mint", "HER ERA"],
  ["#install", "Install"],
  ["#faq", "FAQ"],
];

export default async function Home({ searchParams }: PageProps<"/">) {
  const [{ user }, sp, minted] = await Promise.all([getUser(), searchParams, mintedCount()]);
  const signedIn = !!user;
  const unlocked = signedIn ? (await getEntitlement()).billedPlan !== "free" : false;
  const promo = typeof sp.promo === "string" ? sp.promo.slice(0, 64) : undefined;
  // Coming back from a signed-out "Start free trial": sign in, then carry straight on to where they were going.
  const next = safeNext(sp.next);

  return (
    <main className="flex-1">
      <div className="text-center text-[10px] sm:text-[11px] tracking-[.14em] sm:tracking-[.22em] uppercase py-2 px-3" style={{ background: "#0e0306", color: "var(--muted)" }}>
        Presented by{" "}
        <a className="hover:text-white" href={NW3WD.site} target="_blank" rel="noreferrer">{NW3WD.name}</a>
        <span className="hidden sm:inline">
          <span className="mx-2 opacity-50">·</span>
          <a className="hover:text-white" href={HER_ERA.mintUrl} target="_blank" rel="noreferrer">HER ERA</a>
        </span>
      </div>

      <div className="hero-wash grain">
        <header className="mx-auto max-w-6xl px-5 pt-3 md:py-3 md:min-h-16 flex flex-wrap items-center gap-x-8 gap-y-2">
          <Link href="/" className="shrink-0"><Wordmark className="text-2xl whitespace-nowrap" /></Link>
          <nav className="hidden md:flex gap-6 text-[11px] tracking-[.2em] uppercase" style={{ color: "color-mix(in srgb, var(--text) 75%, transparent)" }}>
            {NAV.map(([href, label]) => (
              <a key={href} href={href} className="hover:text-white">{label}</a>
            ))}
          </nav>
          <div className="ml-auto shrink-0">
            {signedIn ? (
              <Link className="btn btn-outline whitespace-nowrap" href="/dashboard">Open dashboard</Link>
            ) : (
              <SignInButton label="Sign in" primary={false} next={next ?? "/dashboard"} />
            )}
          </div>
          {/* Phones: the same links as a row you can swipe. */}
          <nav
            aria-label="Sections"
            className="md:hidden w-full -mx-5 px-5 flex gap-5 overflow-x-auto py-2 text-[11px] tracking-[.16em] uppercase whitespace-nowrap"
            style={{ color: "color-mix(in srgb, var(--text) 75%, transparent)" }}
          >
            {NAV.map(([href, label]) => (
              <a key={href} href={href} className="hover:text-white">{label}</a>
            ))}
          </nav>
        </header>

        <section className="mx-auto max-w-6xl px-5 pt-10 md:pt-14 pb-20 grid gap-12 lg:grid-cols-[1.25fr_1fr] items-center">
          <div>
            <div className="eyebrow">For everyone who hosts X Spaces</div>
            <h1 className="mt-5 font-display text-[3.1rem] sm:text-7xl leading-[0.95] tracking-tight">
              Find out who&apos;s actually <em className="italic" style={{ color: "var(--accent)" }}>tapped in.</em>
            </h1>
            <p className="mt-6 max-w-xl text-lg" style={{ color: "color-mix(in srgb, var(--text) 80%, transparent)" }}>
              Tapped In counts every reaction in your X Spaces, by account. Know who your real supporters are, run
              giveaways people trust, and have real numbers when a sponsor asks how it went.
            </p>
            {sp.error && <p className="mt-4 text-sm" style={{ color: "var(--hot)" }}>Sign in didn&apos;t go through. Try again?</p>}
            {sp.signin && !signedIn && (
              <p className="mt-4 text-sm" style={{ color: "var(--hot)" }}>
                {next?.startsWith("/api/billing/checkout") ? "Sign in with X first, and we'll take you straight to checkout." : "Sign in with X to get to your dashboard."}
              </p>
            )}
            <div className="mt-8 flex flex-wrap items-start gap-3">
              {signedIn ? (
                <Link className="btn btn-primary" href="/dashboard">Open your dashboard</Link>
              ) : (
                <div className="w-full sm:w-auto sm:max-w-[19rem]">
                  <SignInButton label={next ? "Sign in with X to continue" : "Start free with X"} next={next ?? "/dashboard"} note />
                </div>
              )}
              <a href="#pricing" className="btn btn-outline">See what&apos;s included</a>
            </div>
            <p className="mt-6 text-sm muted max-w-xl">
              Free to start. The full plan is ${PRICE}/month with {TRIAL_DAYS} days free and no card to start, or{" "}
              <a className="link" href="#mint">hold one HER ERA</a> and it&apos;s free.
            </p>
          </div>

          <SampleBoard />
        </section>
      </div>

      <section id="what" className="paper scroll-mt-6">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="eyebrow">What it does</div>
          <h2 className="mt-3 font-display text-4xl sm:text-5xl tracking-tight max-w-2xl leading-[1.02]">
            Your room, written down. <em className="italic" style={{ color: "var(--accent)" }}>Every reaction, every person.</em>
          </h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([icon, title, body]) => (
              <div key={title} className="card">
                <div className="text-2xl emoji">{icon}</div>
                <h3 className="mt-3 font-display text-xl">{title}</h3>
                <p className="mt-1.5 text-sm muted leading-relaxed">{body}</p>
              </div>
            ))}
            <div className="card" style={{ background: "transparent", borderStyle: "dashed" }}>
              <h3 className="font-display text-xl">What it doesn&apos;t do</h3>
              <p className="mt-1.5 text-sm muted leading-relaxed">
                It can&apos;t tell you who listened without reacting, because X doesn&apos;t share that. It doesn&apos;t post
                anything to X. And it doesn&apos;t make up numbers to make your Space look bigger.
              </p>
            </div>
          </div>
          <div className="mt-10 flex flex-wrap items-center gap-2" aria-label="The reactions Tapped In counts">
            {REACTIONS.map((e) => (
              <span key={e} className="emoji text-2xl rounded-full w-12 h-12 grid place-items-center" style={{ background: "var(--panel)", border: "1px solid var(--line)" }}>{e}</span>
            ))}
            <span className="text-sm muted ml-2">All ten reactions X gives your listeners. Tapped In counts every one.</span>
          </div>
        </div>
      </section>

      <section id="pricing" className="scroll-mt-6">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="eyebrow">Pricing</div>
          <h2 className="mt-3 font-display text-4xl sm:text-5xl tracking-tight">
            Three ways in: <em className="italic" style={{ color: "var(--accent)" }}>subscribe, use a promo code, or hold one HER ERA.</em>
          </h2>
          <div className="mt-6 grid gap-3 md:grid-cols-3 max-w-5xl">
            <div className="rounded-2xl p-4" style={{ background: "var(--panel)", border: "1px solid var(--line)" }}>
              <div className="font-bold">1. Subscribe</div>
              <p className="text-sm muted mt-1">${PRICE}/month. Try it free for {TRIAL_DAYS} days, no card needed. Want to skip the trial? Subscribe now.</p>
            </div>
            <div className="rounded-2xl p-4" style={{ background: "var(--panel)", border: "1px solid var(--line)" }}>
              <div className="font-bold">2. Use a promo code</div>
              <p className="text-sm muted mt-1">Got a code? Enter it on your Plan &amp; billing page. We&apos;ll open checkout with it filled in.</p>
            </div>
            <div className="rounded-2xl p-4" style={{ background: "var(--panel)", border: "1px solid var(--line)" }}>
              <div className="font-bold">3. Hold one HER ERA</div>
              <p className="text-sm muted mt-1">Link the wallet that holds it. The whole plan is free for as long as you keep it. <a className="link" href="#mint">How it works</a></p>
            </div>
          </div>
          <p className="mt-4 text-sm muted max-w-3xl">Any of these unlocks the same thing: everything below. Or stay on Free for as long as you like.</p>
          <div className="mt-10">
            <PricingCards signedIn={signedIn} unlocked={unlocked} promo={promo} />
          </div>
        </div>
      </section>

      <MintSection minted={minted} verifyHref={signedIn ? "/dashboard/billing#mint" : null} />

      <section id="install" className="mx-auto max-w-6xl px-5 py-20 scroll-mt-6">
        <div className="grid gap-10 md:grid-cols-[1.2fr_1fr] items-center">
          <div>
            <div className="eyebrow">Set up</div>
            <h2 className="mt-3 font-display text-4xl tracking-tight">About five minutes, once.</h2>
            <ol className="mt-8 space-y-5">
              {[
                ["Sign in with X.", "Your dashboard is tied to your X account."],
                ["Download the extension and load it in Chrome.", "It isn't on the Chrome Web Store yet, so you add it in Developer mode. The dashboard walks you through it."],
                ["Paste your Tapped In key into it.", "You get the key on your dashboard. It connects the extension to your account."],
                ["Open your Space on x.com.", "Reactions land on your dashboard live while you talk."],
              ].map(([t, d], i) => (
                <li key={t} className="flex gap-4">
                  <span className="font-display italic text-3xl leading-none w-8" style={{ color: "var(--accent)" }}>{i + 1}</span>
                  <span><b>{t}</b> <span className="muted">{d}</span></span>
                </li>
              ))}
            </ol>
          </div>
          <div className="card space-y-3">
            {signedIn ? (
              <Link className="btn btn-primary w-full justify-center" href="/dashboard/extension">Set up the extension</Link>
            ) : (
              <SignInButton next="/dashboard/extension" label="Sign in and set up" />
            )}
            <a className="btn w-full justify-center" href="/tappedin-extension.zip" download>Download the extension (.zip)</a>
            <p className="text-xs muted">Needs Chrome (or Brave or Edge) on a computer; extensions don&apos;t run on phones.</p>
          </div>
        </div>
      </section>

      <section className="paper">
        <div className="mx-auto max-w-6xl px-5 py-20 grid gap-10 md:grid-cols-[1fr_1.3fr] items-center">
          <div>
            <div className="eyebrow">Presented by</div>
            <h2 className="mt-3 font-display text-4xl tracking-tight leading-[1.02]">
              {NW3WD.name}<span style={{ color: "var(--accent)" }}>.</span>
            </h2>
          </div>
          <div>
            <p className="text-lg leading-relaxed">
              Tapped In is presented by National Web3 Women&apos;s Day, home of the largest X Space for women in Web3,
              and HER ERA. Hosts deserve to know who shows up for them. It works for anyone who hosts a Space, and you
              don&apos;t need a wallet or any crypto to use it.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a className="btn btn-primary" href={NW3WD.x} target="_blank" rel="noreferrer">Follow {NW3WD.handle}</a>
              <a className="btn" href={NW3WD.site} target="_blank" rel="noreferrer">nationalweb3womensday.com ↗</a>
            </div>
          </div>
        </div>
      </section>

      <section id="faq" className="mx-auto max-w-3xl px-5 py-20 scroll-mt-6 w-full">
        <div className="eyebrow">FAQ</div>
        <h2 className="mt-3 font-display text-4xl tracking-tight">Honest answers.</h2>
        <div className="mt-8 space-y-2">
          {FAQ.map(([q, a]) => (
            <details key={q} className="card group">
              <summary className="font-bold cursor-pointer list-none flex items-center justify-between gap-4">
                {q}
                <span className="font-display text-xl group-open:rotate-45 transition-transform" style={{ color: "var(--accent)" }} aria-hidden>+</span>
              </summary>
              <div className="mt-2 text-sm muted leading-relaxed">{a}</div>
            </details>
          ))}
        </div>
        <p className="mt-6 text-sm muted">Still stuck? <Link className="link" href="/support">Support</Link> has the common fixes and a way to reach us.</p>
      </section>

      <section id="friends" className="mx-auto max-w-6xl px-5 pb-20 scroll-mt-6">
        <div className="card p-6 sm:p-10">
          <div className="eyebrow">Friends of Tapped In</div>
          <h2 className="mt-3 font-display text-3xl sm:text-4xl tracking-tight">
            Want your Spaces remembered? Check out Re:Cap.
          </h2>
          <div className="mt-5 grid gap-6 md:grid-cols-2 max-w-5xl text-sm leading-relaxed">
            <p>
              <a className="link" href="https://recapspaces.com/" target="_blank" rel="noopener noreferrer">Re:Cap</a>{" "}
              turns X Spaces into written recaps you can actually read. Each one has a one-minute TL;DR, timestamped
              highlights, quotes you can press play on, and every speaker credited by name. They&apos;ve already recapped
              over 950 Spaces, and reading them is free with no account. Dan of Brokenreality built it because he kept
              missing the Spaces he loved.
            </p>
            <p>
              <b>Hosting?</b> Their{" "}
              <a className="link" href="https://recapspaces.com/soundboard/" target="_blank" rel="noopener noreferrer">Soundboard</a>{" "}
              puts 36 sound pads on your keyboard right next to your Space on x.com. You can play your best lines into the
              room, clip the last 30 seconds live, and run a music bed underneath. It&apos;s $6 a month and runs in Chrome
              on a computer.
            </p>
          </div>
          <p className="mt-6 text-base leading-relaxed">
            Tapped In shows you who&apos;s in the room. Re:Cap makes sure what they said doesn&apos;t disappear. They go great together.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a className="btn btn-primary" href="https://recapspaces.com/" target="_blank" rel="noopener noreferrer">Visit Re:Cap</a>
            <a className="btn" href="https://recapspaces.com/soundboard/" target="_blank" rel="noopener noreferrer">See the Soundboard</a>
            <a className="btn" href="https://x.com/recap_spaces" target="_blank" rel="noopener noreferrer">Follow @recap_spaces</a>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}

/** A clearly labelled example of the live leaderboard, so people can see what they get. */
function SampleBoard() {
  const rows: [string, string, number][] = [
    ["@ava_onchain", "💜", 142],
    ["@maya.builds", "👏", 118],
    ["@jo_writes", "💯", 96],
    ["@priya_eth", "😂", 71],
  ];
  return (
    <div className="card shadow-2xl" style={{ background: "rgba(22,5,9,.72)", backdropFilter: "blur(6px)" }}>
      <div className="flex items-center justify-between">
        <span className="pill pill-live">● Live · example</span>
        <span className="text-xs muted">peak 1,284 listening</span>
      </div>
      <div className="mt-4 font-display text-2xl">Top reactors</div>
      <ol className="mt-3 space-y-2">
        {rows.map(([h, e, n], i) => (
          <li key={h} className="flex items-center gap-3 rounded-xl px-3 py-2" style={{ background: "var(--panel-2)" }}>
            <span className="font-display italic w-5" style={{ color: "var(--accent)" }}>{i + 1}</span>
            <span className="flex-1 text-sm">{h}</span>
            <span className="emoji">{e}</span>
            <span className="text-sm font-bold tabular-nums">{n}</span>
          </li>
        ))}
      </ol>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[["2,417", "reactions"], ["386", "people"], ["41", "new faces"]].map(([v, l]) => (
          <div key={l} className="rounded-xl py-2" style={{ border: "1px solid var(--line)" }}>
            <div className="font-display text-xl">{v}</div>
            <div className="text-[10px] uppercase tracking-[.16em] muted">{l}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
