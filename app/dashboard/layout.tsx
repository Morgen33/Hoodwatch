import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/SignInButton";
import { getUser } from "@/lib/supabase/server";
import { getEntitlement } from "@/lib/billing/entitlements";
import { planAllows, type Feature } from "@/lib/billing/plans";
import { Wordmark } from "@/components/Wordmark";
import { isAdminHandle } from "@/lib/billing/access";

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const { supabase, user } = await getUser();
  if (!user) redirect("/?signin=1");
  const [{ data: profile }, ent] = await Promise.all([
    supabase.from("profiles").select("x_handle, avatar_url").eq("id", user.id).single(),
    getEntitlement(),
  ]);

  const nav: [string, string, Feature?][] = [
    ["/dashboard", "Spaces"],
    ["/dashboard/compare", "Compare", "compare"],
    ["/dashboard/community", "Community", "community"],
    ["/dashboard/regulars", "Regulars", "regulars"],
    ["/dashboard/sponsors", "Sponsors", "sponsors"],
    ["/dashboard/campaigns", "Allowlists", "allowlists"],
    ["/dashboard/extension", "Extension"],
  ];
  if (isAdminHandle(profile?.x_handle, process.env)) nav.push(["/dashboard/admin", "Admin"]);
  const trialDays = ent.trialDaysLeft;
  const planLabel = ent.comped
    ? "Tapped In"
    : ent.holderAccess
      ? "Tapped In · HER ERA"
      : trialDays != null
        ? `Trial · ${trialDays}d left`
        : ent.billedPlan === "free"
          ? "Free · unlock"
          : "Tapped In";

  return (
    <div className="flex-1 flex flex-col">
      <div className="text-center text-[10px] tracking-[.22em] uppercase py-1.5 no-print" style={{ background: "#0e0306", color: "var(--muted)" }}>
        Presented by National Web3 Women&apos;s Day · HER ERA
      </div>
      <header className="border-b no-print" style={{ borderColor: "var(--line)", background: "linear-gradient(180deg, #2a080d 0%, var(--bg) 100%)" }}>
        <div className="mx-auto max-w-6xl px-5 min-h-14 py-2 flex flex-wrap items-center gap-x-6 gap-y-1">
          <Link href="/dashboard" className="shrink-0"><Wordmark className="text-xl" /></Link>
          <nav className="order-last w-full md:order-none md:w-auto flex gap-1 overflow-x-auto -mx-2 md:mx-0">
            {nav.map(([href, label, feature]) => (
              <Link key={href} href={href} className="px-3 py-1.5 rounded-full text-sm muted hover:text-white hover:bg-white/5 whitespace-nowrap">
                {label}
                {feature && !planAllows(ent.plan, feature) && <span className="ml-1 text-xs" aria-label="locked">🔒</span>}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <Link href="/dashboard/billing" className={`pill whitespace-nowrap ${ent.billedPlan === "free" ? "" : "pill-live"}`}>{planLabel}</Link>
            {profile?.avatar_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.avatar_url} alt="" width={28} height={28} className="rounded-full" />
            )}
            <span className="text-sm hidden sm:inline">@{profile?.x_handle ?? "you"}</span>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl w-full px-5 py-8 flex-1">
        {ent.disabled && (
          <div className="card mb-6 text-sm" style={{ borderColor: "var(--hot)" }}>
            This account has been switched off, so there is no paid plan and nothing new is saved. If that is a mistake, email us from the Support page.
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
