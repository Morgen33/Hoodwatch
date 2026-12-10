import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadEntitlement, paywallEnforced } from "@/lib/billing/entitlements";
import { extensionFeatures, type Plan } from "@/lib/billing/plans";

// The Chrome extension asks this on load and every few minutes: "what does this key's owner get?"
// Free hosts only see live emoji counts in the extension; the one paid plan (sent as "pro", which every extension
// version since 1.9 unlocks fully) opens the rest. Reactions keep syncing for everyone.
// SITE stays on the old domain for now: extension v1.9.7 only accepts upgrade links there (it still serves the same site).
// The key arrives in a POST body (never a URL) and is matched the same way ingest_events matches it: SHA-256 hex vs profiles.ingest_token_hash.

const SITE = "https://tappedin-spaces.vercel.app";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
  "cache-control": "no-store",
};

function reply(plan: Plan, extra: Record<string, unknown> = {}, status = 200) {
  return NextResponse.json(
    { plan, features: extensionFeatures(plan), upgradeUrl: `${SITE}/#pricing`, checkedAt: Date.now(), ...extra },
    { status, headers: CORS },
  );
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(req: Request) {
  // Gating only switches on once billing is fully set up, same as the dashboard. Until then everyone gets everything.
  if (!paywallEnforced()) return reply("pro", { enforced: false, keyValid: null });

  const raw = await req.text().catch(() => "");
  let key = "";
  try {
    key = String(JSON.parse(raw).key ?? "").trim();
  } catch {
    /* not JSON: treated as no key */
  }
  // No key, or one that can't be ours: they're on the free view.
  if (!/^hw_[0-9a-f]{48}$/.test(key)) return reply("free", { enforced: true, keyValid: false });

  const db = createAdminClient();
  if (!db) return reply("free", { enforced: true, keyValid: null }, 503);

  const hash = createHash("sha256").update(key).digest("hex");
  const { data: profile, error } = await db.from("profiles").select("id").eq("ingest_token_hash", hash).maybeSingle();
  if (error) return reply("free", { enforced: true, keyValid: null }, 503);
  if (!profile) return reply("free", { enforced: true, keyValid: false });

  // Lets the billing page say "your extension last checked in at…". Only written when it's a few minutes stale, to keep writes rare.
  await db
    .from("profiles")
    .update({ extension_seen_at: new Date().toISOString() })
    .eq("id", profile.id)
    .or(`extension_seen_at.is.null,extension_seen_at.lt.${new Date(Date.now() - 2 * 60_000).toISOString()}`)
    .then(() => null, () => null);

  const ent = await loadEntitlement(db, profile.id as string);
  return reply(ent.plan, { enforced: ent.enforced, keyValid: true, billedPlan: ent.billedPlan, comped: ent.comped, holder: !!ent.holderAccess });
}
