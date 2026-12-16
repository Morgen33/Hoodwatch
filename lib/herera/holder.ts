import { logEvent } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/admin";
import { claimableHeldBy } from "./chain";
import { isTeamWallet, planForHeld } from "./config";
import { HOLDER_CHECK_STALE_AT, holderCheckIsFresh } from "./owners";

export { LINKED_CHAIN_UNREAD } from "./owners";

export class HerEraError extends Error {}

function admin() {
  const a = createAdminClient();
  if (!a) throw new HerEraError("HER ERA verification isn't switched on yet. Check back soon.");
  return a;
}

function failureText(err: unknown) {
  const scrub = (s: string) => s.replace(/https?:\/\/\S+/g, "[rpc]").slice(0, 300);
  if (err && typeof err === "object") {
    const e = err as { shortMessage?: unknown; details?: unknown; message?: unknown };
    const parts = [e.shortMessage, e.details].filter((s): s is string => typeof s === "string" && s.length > 0);
    if (parts.length) return scrub(parts.join(": "));
  }
  return scrub(err instanceof Error ? err.message : String(err));
}

/**
 * Re-reads the host's linked wallet, claims any unclaimed tokens they hold, releases tokens they've sold,
 * and unlocks the whole plan (1 or more) for as long as they keep one. Called from billing visits, linking, and the daily cron.
 * A failed chain read is logged and the wallet is left unchecked, so the next visit tries again.
 */
export async function refreshHolder(userId: string) {
  const db = admin();
  const { data: wallets } = await db.from("her_era_wallets").select("address").eq("user_id", userId);
  try {
    const held: { tokenId: number; address: string }[] = [];
    const perWallet: { address: string; held: number }[] = [];
    for (const w of wallets ?? []) {
      if (isTeamWallet(w.address)) {
        perWallet.push({ address: w.address, held: 0 });
        continue;
      }
      const tokens = await claimableHeldBy(w.address);
      perWallet.push({ address: w.address, held: tokens.length });
      held.push(...tokens);
    }

    const mine = new Set(held.map((t) => t.tokenId));

    // Release anything this account claimed but no longer holds, so the new owner can claim it.
    const { data: existing } = await db.from("her_era_claims").select("token_id").eq("user_id", userId);
    const stale = (existing ?? []).map((c) => c.token_id as number).filter((id) => !mine.has(id));
    if (stale.length) await db.from("her_era_claims").delete().eq("user_id", userId).in("token_id", stale);

    // Tokens this wallet holds that are still claimed by someone else: those people sold, so free them and take them.
    if (held.length) {
      const { data: others } = await db.from("her_era_claims").select("token_id, user_id").in("token_id", held.map((t) => t.tokenId));
      const steal = (others ?? []).filter((c) => c.user_id !== userId).map((c) => c.token_id as number);
      if (steal.length) await db.from("her_era_claims").delete().in("token_id", steal);
      // The people those tokens came from lose what they no longer hold right away, so one NFT can't unlock several accounts.
      const prevOwners = [...new Set((others ?? []).filter((c) => c.user_id !== userId).map((c) => c.user_id as string))];
      for (const prev of prevOwners) {
        const { data: left } = await db.from("her_era_claims").select("token_id").eq("user_id", prev);
        const n = (left ?? []).length;
        const t = new Date().toISOString();
        await db.from("her_era_access").upsert(
          { user_id: prev, access_plan: planForHeld(n), held: n, holder_checked_at: t, updated_at: t },
          { onConflict: "user_id" },
        );
      }
      const { error } = await db.from("her_era_claims").upsert(
        held.map((t) => ({ token_id: t.tokenId, user_id: userId, address: t.address })),
        { onConflict: "token_id" },
      );
      if (error) throw new HerEraError("Couldn't reserve one of those tokens. Refresh and try again.");
    }

    const { data: claims } = await db.from("her_era_claims").select("token_id").eq("user_id", userId);
    const counted = (claims ?? []).filter((c) => mine.has(c.token_id as number)).length;
    const plan = planForHeld(counted);
    const now = new Date().toISOString();
    await db.from("her_era_access").upsert(
      { user_id: userId, access_plan: plan, held: counted, holder_checked_at: now, updated_at: now },
      { onConflict: "user_id" },
    );
    // Only a finished read counts as checked. A throw above leaves the previous mark, and the catch below clears it.
    for (const row of perWallet) {
      await db.from("her_era_wallets").update({ held: row.held, last_checked_at: now }).eq("address", row.address);
    }
    return { held: counted, plan };
  } catch (err) {
    await logEvent("herera_holder_check_failed", {
      userId,
      addresses: (wallets ?? []).map((w) => w.address),
      message: failureText(err),
    });
    if (wallets?.length) {
      const { error } = await db.from("her_era_wallets").update({ last_checked_at: HOLDER_CHECK_STALE_AT }).eq("user_id", userId);
      if (error) console.error(`[tappedin] herera_holder_uncheck_failed ${error.message}`);
    }
    throw err;
  }
}

/** Billing-page visits re-check the chain, but not more than once every 10 minutes per account (the daily cron and linking always do a full check). */
export async function refreshHolderIfStale(userId: string, maxAgeMs = 10 * 60_000) {
  const db = admin();
  const { data } = await db.from("her_era_wallets").select("last_checked_at").eq("user_id", userId);
  if (!data?.length) return null;
  const now = Date.now();
  const fresh = data.every((w) => holderCheckIsFresh(w.last_checked_at as string | null, now, maxAgeMs));
  return fresh ? null : refreshHolder(userId);
}
