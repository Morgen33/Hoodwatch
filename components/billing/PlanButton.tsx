import type { ReactNode } from "react";

/** Posts to our checkout route, which redirects to Stripe Checkout. */
export function PlanButton({
  plan,
  children,
  primary,
  defaultPromo,
}: {
  plan: "host" | "pro";
  children: ReactNode;
  primary?: boolean;
  defaultPromo?: string;
}) {
  return (
    <form action="/api/billing/checkout" method="post">
      <input type="hidden" name="plan" value={plan} />
      <label className="block mb-3 text-left">
        <span className="text-xs muted">Have a code?</span>
        <input
          name="promo"
          defaultValue={defaultPromo}
          autoComplete="off"
          spellCheck={false}
          className="input mt-1"
          placeholder="Optional"
          aria-label="Promotion code"
        />
      </label>
      <button className={`btn ${primary ? "btn-primary" : ""} w-full justify-center`}>{children}</button>
    </form>
  );
}

export function PortalButton({ children = "Manage subscription" }: { children?: ReactNode }) {
  return (
    <form action="/api/billing/portal" method="post">
      <button className="btn">{children}</button>
    </form>
  );
}
