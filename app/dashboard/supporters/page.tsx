import { redirect } from "next/navigation";
import { lockedFor } from "@/components/billing/Gate";

// Supporter profiles live under /dashboard/supporters/<handle>; the list is the Regulars tab.
export default async function Supporters({ searchParams }: PageProps<"/dashboard/supporters">) {
  const locked = await lockedFor("supporters");
  if (locked) return locked;
  const { q } = await searchParams;
  const h = (Array.isArray(q) ? q[0] : q)?.trim().replace(/^@/, "");
  if (h && /^[A-Za-z0-9_]{1,15}$/.test(h)) redirect(`/dashboard/supporters/${h}`);
  redirect(h ? `/dashboard/regulars?q=${encodeURIComponent(h)}` : "/dashboard/regulars");
}
