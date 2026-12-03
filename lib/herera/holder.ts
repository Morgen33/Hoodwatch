import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/billing/stripe";
import { heldBy, paidMintsHeldBy } from "./chain";
import { MINT_ACCESS } from "./config";

/** Stripe coupon for the HER ERA holder price ($5 off Host, forever, while you hold). TEST and LIVE use the same id. */
export const HOLDER_COUPON = process.env.STRIPE_HOLDER_COUPON || "TAPPEDIN_HOLDER_5";

const DAY = 86_400_000;
export class HerEraError extends Error {}

function admin() {
  const a = createAdminClient();
  if (!a) throw new HerEraError("HER ERA verification isn't switched on yet. Check back soon.");
  return a;
}

/**
 * Re-reads how many HER ERA each of the host's linked wallets holds, stores it, and updates holder status.
 * If they no longer hold any, the holder price comes off their subscription (from the next invoice).
 */
export async function refreshHolder(userId: string) {
  const db = admin();
  const { data: wallets } = await db.from("her_era_wallets").select("address").eq("user_id", userId);
  let total = 0;
  for (const w of wallets ?? []) {
    const n = await heldBy(w.address);
    total += n;
    await db.from("her_era_wallets").update({ held: n, last_checked_at: new Date().toISOString() }).eq("address", w.address);
  }
  const holder = total > 0;
  const now = new Date().toISOString();
  await db.from("her_era_access").upsert({ user_id: userId, holder, holder_checked_at: now, updated_at: now }, { onConflict: "user_id" });
  if (!holder) await dropHolderDiscount(userId).catch((e) => console.error("drop holder discount failed", e instanceof Error ? e.message : e));
  return { holder, held: total };
}

async function dropHolderDiscount(userId: string) {
  const stripe = getStripe();
  if (!stripe) return;
  const { data: sub } = await admin().from("subscriptions").select("stripe_subscription_id").eq("user_id", userId).maybeSingle();
  if (!sub?.stripe_subscription_id) return;
  const s = await stripe.subscriptions.retrieve(sub.stripe_subscription_id, { expand: ["discounts"] });
  const list = (s.discounts ?? []).filter((d): d is Stripe.Discount => typeof d !== "string");
  const couponOf = (d: Stripe.Discount) => {
    const c = d.source?.coupon;
    return typeof c === "string" ? c : c?.id;
  };
  if (!list.some((d) => couponOf(d) === HOLDER_COUPON)) return;
  const keep = list.filter((d) => couponOf(d) !== HOLDER_COUPON).map((d) => ({ discount: d.id }));
  await stripe.subscriptions.update(s.id, { discounts: keep.length ? keep : "" });
}

/** Paid mints in the host's linked wallets that haven't unlocked anything yet. */
export async function unclaimedMints(userId: string) {
  const db = admin();
  const { data: wallets } = await db.from("her_era_wallets").select("address").eq("user_id", userId);
  const mints = (await Promise.all((wallets ?? []).map(async (w) => (await paidMintsHeldBy(w.address)).map((m) => ({ ...m, address: w.address }))))).flat();
  if (!mints.length) return [];
  const { data: claimed } = await db.from("her_era_claims").select("token_id").in("token_id", mints.map((m) => m.tokenId));
  const taken = new Set((claimed ?? []).map((c) => c.token_id as number));
  return mints.filter((m) => !taken.has(m.tokenId));
}

/** Uses 1 mint for Host or 3 for Pro, and adds the free days. Each token can only ever be used once. */
export async function claimMintAccess(userId: string, plan: "host" | "pro") {
  const db = admin();
  const rule = MINT_ACCESS[plan];
  const open = await unclaimedMints(userId);
  if (open.length < rule.mints) {
    throw new HerEraError(
      open.length
        ? `You have ${open.length} unused mint${open.length === 1 ? "" : "s"}. ${plan === "pro" ? "Pro" : "Host"} needs ${rule.mints}.`
        : "No unused HER ERA mints found in your linked wallets. Mints have to come from the wallet you linked, still be in it, and not be a free claim.",
    );
  }

  const { data: acc } = await db.from("her_era_access").select("access_plan, access_until").eq("user_id", userId).maybeSingle();
  const now = Date.now();
  const activeUntil = acc?.access_until ? +new Date(acc.access_until) : 0;
  const active = activeUntil > now;
  if (active && acc?.access_plan === "pro" && plan === "host") {
    throw new HerEraError("You already have free Pro running. Claim Host once it ends, or add 3 mints for more Pro.");
  }

  const use = open.slice(0, rule.mints);
  const { error } = await db
    .from("her_era_claims")
    .insert(use.map((m) => ({ token_id: m.tokenId, user_id: userId, address: m.address, mint_tx: m.tx, plan })));
  if (error) throw new HerEraError("One of those tokens was just used by another account. Refresh and try again.");

  // Pro on top of running Host: the Host days left carry over into the new stretch.
  const until = new Date(Math.max(now, activeUntil) + rule.days * DAY).toISOString();
  await db
    .from("her_era_access")
    .upsert({ user_id: userId, access_plan: plan, access_until: until, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  return { plan, until, tokens: use.map((m) => m.tokenId) };
}
