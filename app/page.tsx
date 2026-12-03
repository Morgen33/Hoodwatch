import Link from "next/link";
import { SignInButton } from "@/components/SignInButton";
import { getUser } from "@/lib/supabase/server";
import { foundingSpotsLeft } from "@/lib/billing/stripe";
import { PricingCards } from "@/components/billing/PricingCards";
import { FOUNDING_LIMIT, FREE_SPACE_LIMIT, PRICE, TRIAL_DAYS } from "@/lib/billing/plans";
import { Wordmark } from "@/components/Wordmark";
import { MintSection } from "@/components/herera/MintSection";
import { mintedCount } from "@/lib/herera/chain";
import { HER_ERA, HOLDER_HOST_PRICE, MINT_ACCESS, NW3WD } from "@/lib/herera/config";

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
    "How does minting HER ERA unlock Tapped In?",
    <>Mint on the <a className="link" href={HER_ERA.mintUrl} target="_blank" rel="noreferrer">HER ERA site</a>, then link the same wallet in Plan &amp; billing by signing a free message. Each paid mint from that wallet unlocks free time once: {MINT_ACCESS.host.mints} mint for {MINT_ACCESS.host.days} days of Host, {MINT_ACCESS.pro.mints} for {MINT_ACCESS.pro.days} days of Pro. After that, you&apos;re still a holder, so Host is ${HOLDER_HOST_PRICE}/month.</>,
  ],
  [
    "I bought a HER ERA on the market. Does it count?",
    `Yes, for the holder price: any HER ERA in a linked wallet gets you Host at $${HOLDER_HOST_PRICE}/month, checked daily. The free time is for new mints only, because that's what supports the artist and National Web3 Women's Day.`,
  ],
  [
    "Is Tapped In only for National Web3 Women's Day?",
    "No. It's presented by National Web3 Women's Day and works for anyone who hosts X Spaces. You don't need an NFT, a wallet or crypto to use it. Paying by card works exactly the same.",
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
  const [{ user }, foundingLeft, sp, minted] = await Promise.all([getUser(), foundingSpotsLeft(), searchParams, mintedCount()]);
  const signedIn = !!user;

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
        <header className="mx-auto max-w-6xl px-5 h-16 flex items-center gap-8">
          <Link href="/"><Wordmark className="text-2xl" /></Link>
          <nav className="hidden md:flex gap-6 text-[11px] tracking-[.2em] uppercase" style={{ color: "color-mix(in srgb, var(--text) 75%, transparent)" }}>
            <a href="#what" className="hover:text-white">What it does</a>
            <a href="#pricing" className="hover:text-white">Pricing</a>
            <a href="#mint" className="hover:text-white">Mint</a>
            <a href="#faq" className="hover:text-white">FAQ</a>
          </nav>
          <div className="ml-auto">
            {signedIn ? (
              <Link className="btn btn-outline" href="/dashboard">Open dashboard</Link>
            ) : (
              <SignInButton label="Sign in" />
            )}
          </div>
        </header>

        <section className="mx-auto max-w-6xl px-5 pt-14 pb-20 grid gap-12 lg:grid-cols-[1.25fr_1fr] items-center">
          <div>
            <div className="eyebrow">For everyone who hosts X Spaces</div>
            <h1 className="mt-5 font-display text-[3.4rem] sm:text-7xl leading-[0.95] tracking-tight">
              Find out who&apos;s actually <em className="italic" style={{ color: "var(--accent)" }}>tapped in.</em>
            </h1>
            <p className="mt-6 max-w-xl text-lg" style={{ color: "color-mix(in srgb, var(--text) 80%, transparent)" }}>
              Tapped In counts every reaction in your X Spaces, by account. Know who your real supporters are, run
              giveaways people trust, and have real numbers when a sponsor asks how it went.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {signedIn ? (
                <Link className="btn btn-primary" href="/dashboard">Open your dashboard</Link>
              ) : (
                <SignInButton label="Start free with X" />
              )}
              <a href="#install" className="btn btn-outline">Install the extension</a>
            </div>
            {sp.error && <p className="mt-4 text-sm" style={{ color: "var(--hot)" }}>Sign in didn&apos;t go through. Try again?</p>}
            {sp.signin && !signedIn && <p className="mt-4 text-sm" style={{ color: "var(--hot)" }}>Sign in with X first, then pick your plan.</p>}
            <p className="mt-6 text-sm muted">
              Free to start. Pay by card, or <a className="link" href="#mint">mint a HER ERA</a> and get Tapped In on us.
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

      <section id="install" className="mx-auto max-w-6xl px-5 py-20 scroll-mt-6">
        <div className="grid gap-10 md:grid-cols-[1.2fr_1fr] items-center">
          <div>
            <div className="eyebrow">Set up</div>
            <h2 className="mt-3 font-display text-4xl tracking-tight">About two minutes, start to finish.</h2>
            <ol className="mt-8 space-y-5">
              {[
                ["Sign in with X.", "Your dashboard is tied to your X account."],
                ["Install the extension.", "Add it to Chrome and paste in your Tapped In key once."],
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
              <Link className="btn btn-primary w-full" href="/dashboard/extension">Install the extension</Link>
            ) : (
              <SignInButton next="/dashboard/extension" label="Sign in and install" />
            )}
            <a className="btn w-full" href="/tappedin-extension.zip" download>Download the extension (.zip)</a>
            <p className="text-xs muted">Chrome on a computer. The dashboard walks you through loading it and gives you your key.</p>
          </div>
        </div>
      </section>

      <section id="pricing" className="paper scroll-mt-6">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="eyebrow">Pricing</div>
          <h2 className="mt-3 font-display text-4xl sm:text-5xl tracking-tight">Two ways in: <em className="italic" style={{ color: "var(--accent)" }}>pay, or mint.</em></h2>
          <p className="mt-3 muted max-w-2xl">
            Start free. Host comes with {TRIAL_DAYS.host} free days, Pro with {TRIAL_DAYS.pro}, and you can cancel in two clicks.
            Or skip the card: a HER ERA mint unlocks free time, and holders get Host for ${HOLDER_HOST_PRICE}/month.
          </p>
          <div className="mt-10">
            <PricingCards signedIn={signedIn} foundingLeft={foundingLeft} />
          </div>
        </div>
      </section>

      <MintSection minted={minted} verifyHref={signedIn ? "/dashboard/billing#mint" : "#pricing"} />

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
      </section>

      <footer className="border-t" style={{ borderColor: "var(--line)" }}>
        <div className="mx-auto max-w-6xl px-5 py-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs muted">
          <Wordmark className="text-base text-[var(--text)]" />
          <span>Presented by <a className="hover:text-white" href={NW3WD.site} target="_blank" rel="noreferrer">{NW3WD.name}</a></span>
          <a className="hover:text-white" href={NW3WD.x} target="_blank" rel="noreferrer">{NW3WD.handle} on X</a>
          <a className="hover:text-white" href={HER_ERA.mintUrl} target="_blank" rel="noreferrer">HER ERA</a>
          <a className="hover:text-white" href="/privacy">Privacy</a>
          <span className="ml-auto">Not affiliated with X Corp.</span>
        </div>
      </footer>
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
