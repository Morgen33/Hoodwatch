/* eslint-disable @next/next/no-img-element */
import { HER_ERA, HOLDER_HOST_PRICE, MINT_ACCESS, NW3WD, herEraArt } from "@/lib/herera/config";
import { PRICE } from "@/lib/billing/plans";

const ART = [1, 2, 3, 4];

/** "Mint to unlock": what a HER ERA gets you in Tapped In, with the live mint count. */
export function MintSection({ minted, verifyHref }: { minted: number | null; verifyHref: string }) {
  const left = minted == null ? null : Math.max(0, HER_ERA.maxSupply - minted);
  const pct = minted == null ? 0 : Math.min(100, (minted / HER_ERA.maxSupply) * 100);
  const nf = (n: number) => n.toLocaleString("en-US");

  const tiers: [string, string, string][] = [
    [
      `Mint ${MINT_ACCESS.host.mints}`,
      `${MINT_ACCESS.host.days} days of Host, free`,
      `Worth $${(PRICE.host * MINT_ACCESS.host.days) / 30}. A mint is about $6–8 all in.`,
    ],
    [
      `Mint ${MINT_ACCESS.pro.mints}`,
      `${MINT_ACCESS.pro.days} days of Pro, free`,
      `Worth $${(PRICE.pro * MINT_ACCESS.pro.days) / 30}. Sponsor reports, tags and the embed included.`,
    ],
    [
      "Hold any",
      `Host at $${HOLDER_HOST_PRICE}/month`,
      `Instead of $${PRICE.host}, for as long as a HER ERA stays in your wallet. Minted or bought, it counts.`,
    ],
  ];

  return (
    <section id="mint" className="hero-wash grain scroll-mt-6">
      <div className="mx-auto max-w-6xl px-5 py-20 grid gap-12 lg:grid-cols-[1.1fr_1fr] items-center">
        <div>
          <div className="eyebrow">Pay, or mint</div>
          <h2 className="mt-4 font-display text-5xl sm:text-6xl leading-[0.95] tracking-tight">
            Mint <em className="italic" style={{ color: "var(--accent)" }}>HER ERA</em>,<br /> unlock Tapped In.
          </h2>
          <p className="mt-5 max-w-xl text-lg" style={{ color: "color-mix(in srgb, var(--text) 80%, transparent)" }}>
            HER ERA is {nf(HER_ERA.maxSupply)} portraits by LN, made for {NW3WD.name}. Mint one on Ethereum and
            Tapped In is on us for a while. Keep holding and Host stays cheaper for good.
          </p>

          <div className="mt-8 space-y-3">
            {tiers.map(([k, title, body]) => (
              <div key={k} className="flex gap-4 items-start rounded-2xl p-4" style={{ background: "rgba(248,242,239,.06)", border: "1px solid rgba(248,242,239,.12)" }}>
                <div className="font-display text-sm italic whitespace-nowrap pt-0.5 w-20 shrink-0" style={{ color: "var(--accent)" }}>{k}</div>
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
            <a className="btn btn-outline" href={verifyHref}>Already hold one? Verify it</a>
          </div>
          <p className="mt-4 text-xs muted max-w-xl">
            The fine print: each token unlocks free time once, for one account. Mint access counts paid mints from the
            wallet you link, still in that wallet (free claims don&apos;t count). Linking a wallet is a free signature, no
            transaction.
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
