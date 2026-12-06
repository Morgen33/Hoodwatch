import type { ReactNode } from "react";

/** Posts to our checkout route, which redirects to Stripe Checkout. */
export function PlanButton({ plan, children, primary }: { plan: "host" | "pro"; children: ReactNode; primary?: boolean }) {
  return (
    <form action="/api/billing/checkout" method="post">
      <input type="hidden" name="plan" value={plan} />
      <button className={`btn ${primary ? "btn-primary" : ""} w-full justify-center`}>{children}</button>
    </form>
  );
}

/** The "I have a code" path: one field, one button. The code picks the plan. */
export function CodeForm({ defaultCode, error }: { defaultCode?: string; error?: string | null }) {
  return (
    <form action="/api/billing/redeem" method="post" className="space-y-2">
      <label className="block">
        <span className="label">Your code</span>
        <div className="mt-1 flex flex-col sm:flex-row gap-2">
          <input
            name="code"
            defaultValue={defaultCode}
            required
            maxLength={64}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="input font-mono uppercase"
            placeholder="e.g. TAPPEDINJANE"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "code-error" : undefined}
          />
          <button className="btn btn-primary shrink-0">Unlock with code</button>
        </div>
      </label>
      {error && (
        <p id="code-error" role="alert" className="text-sm" style={{ color: "var(--hot)" }}>
          {error}
        </p>
      )}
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
