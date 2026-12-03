import type { ReactNode } from "react";

/** Posts to our checkout route, which redirects to Stripe Checkout. */
export function PlanButton({ plan, children, primary }: { plan: "host" | "pro" | "founding" | "holder"; children: ReactNode; primary?: boolean }) {
  return (
    <form action="/api/billing/checkout" method="post">
      <input type="hidden" name="plan" value={plan} />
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
