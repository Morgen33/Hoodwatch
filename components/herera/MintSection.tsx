/* eslint-disable @next/next/no-img-element */
import { HER_ERA, HOLD_TO_UNLOCK, NW3WD, herEraArt } from "@/lib/herera/config";
import { SignInButton } from "@/components/SignInButton";

const ART = [1, 2, 3, 4];

/** "Hold HER ERA": what a HER ERA gets you in Tapped In, with the live minted count. */
/** verifyHref: where a signed-in holder links their wallet; null when signed out (the button signs them in first). */
export function MintSection({ minted, verifyHref }: { minted: number | null; verifyHref: string | null }) {
  const left = minted == null ? null : Math.max(0, HER_ERA.maxSupply - minted);
  const pct = minted == null ? 0 : Math.min(100, (minted / HER_ERA.maxSupply) * 100);
  const nf = (n: number) => n.toLocaleString("en-US");

  const lo = Math.min(...HER_ERA.phasePrices);
  const hi = Math.max(...HER_ERA.phasePrices);
  const steps: [string, string][] = [
    ["Get one", `Mint one (about $${lo}–$${hi} in ETH depending on the mint phase, plus fees) or buy one from someone who has it.`],
    ["Link your wallet", "In Plan & billing, sign a free message to prove the wallet is yours. No transaction, no gas, and we can never move anything."],
    ["Everything unlocks", "The whole Tapped In plan, free, for as long as at least one HER ERA stays in that wallet."],
  ];

  return (
    <section id="mint" className="hero-wash grain scroll-mt-6">
      <div className="mx-auto max-w-6xl px-5 py-20 grid gap-12 lg:grid-cols-[1.1fr_1fr] items-center">
        <div>
          <div className="eyebrow">The other way in</div>
          <h2 className="mt-4 font-display text-5xl sm:text-6xl leading-[0.95] tracking-tight">
            Hold <em className="italic" style={{ color: "var(--accent)" }}>HER ERA</em>,<br /> unlock Tapped In.
          </h2>
          <p className="mt-5 max-w-xl text-lg" style={{ color: "color-mix(in srgb, var(--text) 80%, transparent)" }}>
            HER ERA is an NFT collection on Ethereum: {nf(HER_ERA.maxSupply)} portraits by LN, made for {NW3WD.name}.
            Hold {HOLD_TO_UNLOCK} and you get the whole Tapped In plan free, for as long as you keep it.
          </p>

          <div className="mt-8 space-y-3">
            {steps.map(([title, body], i) => (
              <div key={title} className="flex gap-4 items-start rounded-2xl p-4" style={{ background: "rgba(248,242,239,.06)", border: "1px solid rgba(248,242,239,.12)" }}>
                <div className="font-display text-2xl italic leading-none w-6 shrink-0" style={{ color: "var(--accent)" }}>{i + 1}</div>
                <div>
                  <div className="font-bold">{title}</div>
                  <div className="text-sm muted mt-0.5">{body}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-8">
            <div className="flex items-baseline justify-between text-sm">
              <span>
                <b className="font-display text-2xl">{minted == null ? "—" : nf(minted)}</b>
                <span className="muted"> of {nf(HER_ERA.maxSupply)} minted</span>
              </span>
              {left != null && <span className="muted">{nf(left)} left</span>}
            </div>
            <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(248,242,239,.12)" }}>
              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: "var(--accent)" }} />
            </div>
            <div className="mt-1 text-xs muted">Read live from the HER ERA contract on Ethereum.</div>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <a className="btn btn-primary" href={HER_ERA.mintUrl} target="_blank" rel="noreferrer">Mint HER ERA ↗</a>
            {verifyHref ? (
              <a className="btn btn-outline" href={verifyHref}>Already hold one? Link your wallet</a>
            ) : (
              <div className="w-auto"><SignInButton next="/dashboard/billing#mint" label="Already hold one? Sign in to link it" primary={false} /></div>
            )}
          </div>
          <p className="mt-4 text-xs muted max-w-xl">
            Each token unlocks one Tapped In account at a time. If you sell or move it, the access goes with it. We check daily.
            Owning an NFT is optional: subscribing gets you exactly the same plan.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {ART.map((n, i) => (
            <img
              key={n}
              src={herEraArt(n)}
              alt={`HER ERA #${n} by LN`}
              width={480}
              height={720}
              loading="lazy"
              className={`w-full h-auto rounded-xl shadow-2xl ${i % 2 ? "translate-y-6" : ""}`}
              style={{ border: "1px solid rgba(248,242,239,.14)" }}
            />
          ))}
          <div className="col-span-2 pt-6 text-xs muted text-right">HER ERA #1–4, by LN</div>
        </div>
      </div>
    </section>
  );
}
