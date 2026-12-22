import { PlanButton } from "./PlanButton";

/** Visible code box on Plan & billing. Submitting sends the code through the same checkout path as ?promo=. */
export function PromoCodeForm({ promo, showContinue }: { promo?: string; showContinue?: boolean }) {
  return (
    <section id="promo" className="card space-y-3" style={{ borderColor: "color-mix(in srgb, var(--accent) 45%, transparent)" }}>
      <div>
        <h2 className="font-display text-2xl tracking-tight">Have a promo code?</h2>
        <p className="text-sm muted mt-1">
          Type it here. We&apos;ll open checkout with the code filled in. The code is applied on that checkout page.
        </p>
      </div>
      <form action="/api/billing/checkout" method="post" className="flex flex-col sm:flex-row gap-2">
        <input type="hidden" name="intent" value="code" />
        <div className="sm:flex-1">
          <label className="label" htmlFor="promo-code">Promo code</label>
          <input
            id="promo-code"
            className="input font-mono mt-1"
            name="promo"
            type="text"
            defaultValue={promo ?? ""}
            placeholder="Promo code"
            autoComplete="off"
            spellCheck={false}
            maxLength={64}
          />
        </div>
        <button className="btn btn-primary justify-center shrink-0 sm:self-end">Use this code</button>
      </form>
      {showContinue && (
        <div className="space-y-2">
          <p className="text-sm muted">You can still continue to checkout and type a code there.</p>
          <PlanButton promo={promo}>Continue to checkout</PlanButton>
        </div>
      )}
    </section>
  );
}
