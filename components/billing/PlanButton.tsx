import type { ReactNode } from "react";

/** Posts to our checkout route, which redirects to Stripe Checkout for the Tapped In plan. A promo code, if passed, is pre-applied. */
export function PlanButton({ children, primary, promo, mode }: { children: ReactNode; primary?: boolean; promo?: string; mode?: "code" }) {
  return (
    <form action="/api/billing/checkout" method="post">
      {promo && <input type="hidden" name="promo" value={promo} />}
      {mode && <input type="hidden" name="mode" value={mode} />}
      <button className={`btn ${primary ? "btn-primary" : ""} w-full justify-center`}>{children}</button>
    </form>
  );
}

export function PortalButton({ children = "Manage billing", primary }: { children?: ReactNode; primary?: boolean }) {
  return (
    <form action="/api/billing/portal" method="post">
      <button className={`btn ${primary ? "btn-primary" : ""}`}>{children}</button>
    </form>
  );
}

/** Opens Stripe's portal straight on "add a card", so a trial (or a year-long code) carries on when it ends. */
export function AddCardButton({ children = "Add a card", primary = true }: { children?: ReactNode; primary?: boolean }) {
  return (
    <form action="/api/billing/portal" method="post">
      <input type="hidden" name="flow" value="card" />
      <button className={`btn ${primary ? "btn-primary" : ""}`}>{children}</button>
    </form>
  );
}

/**
 * "Subscribe now — $10/month": Stripe Checkout for the same plan with no free trial, so it's paid today.
 * For someone already in a trial, the checkout route turns that trial into a paid subscription instead of starting a second one.
 */
export function SubscribeNowButton({ children, promo, primary }: { children: ReactNode; promo?: string; primary?: boolean }) {
  return (
    <form action="/api/billing/checkout" method="post">
      {promo && <input type="hidden" name="promo" value={promo} />}
      <input type="hidden" name="mode" value="now" />
      <button className={`btn ${primary ? "btn-primary" : "btn-outline"} w-full justify-center`}>{children}</button>
    </form>
  );
}
