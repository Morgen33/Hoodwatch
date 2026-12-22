import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadEntitlement, paywallEnforced } from "@/lib/billing/entitlements";
import { extensionFeatures, type Plan } from "@/lib/billing/plans";
import { allow, clientIp } from "@/lib/ratelimit";
import { EXTENSION_VERSION } from "@/lib/extension";

// The Chrome extension asks this on load and every few minutes: "what does this key's owner get?"
// Free hosts only see live emoji counts in the extension; the one paid plan (sent as "pro", which every extension
// version since 1.9 unlocks fully) opens the rest. Reactions keep syncing for everyone.
// Upgrade links: extension v1.9.7 and older only accept links on the old domain (it still serves the same site), so they
// keep getting that. v1.22.0+ sends its version ("ext") and accepts tappedin.fun, so it gets the real domain.
// The key arrives in a POST body (never a URL) and is matched the same way ingest_events matches it: SHA-256 hex vs profiles.ingest_token_hash.

const OLD_SITE = "https://tappedin-spaces.vercel.app";
const SITE = "https://tappedin.fun";

/** True for an extension build that accepts tappedin.fun upgrade links (v1.22.0 and later). */
function acceptsNewSite(ext: unknown) {
  const m = /^(\d{1,3})\.(\d{1,3})(?:\.(\d{1,3}))?$/.exec(String(ext ?? "").trim());
  if (!m) return false;
  const major = Number(m[1]), minor = Number(m[2]);
  return major > 1 || (major === 1 && minor >= 22);
}
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
  "cache-control": "no-store",
};

function reply(site: string, plan: Plan, extra: Record<string, unknown> = {}, status = 200) {
  return NextResponse.json(
    { plan, features: extensionFeatures(plan), upgradeUrl: `${site}/dashboard/billing`, checkedAt: Date.now(), latest: EXTENSION_VERSION, updateUrl: `${SITE}/dashboard/extension`, ...extra },
    { status, headers: CORS },
  );
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(req: Request) {
  // Gating only switches on once billing is fully set up, same as the dashboard. Until then everyone gets everything.
  const raw = await req.text().catch(() => "");
  let key = "";
  let ext: unknown = null;
  try {
    const body = JSON.parse(raw);
    key = String(body?.key ?? "").trim();
    ext = body?.ext;
  } catch {
    /* not JSON: treated as no key */
  }
  const site = acceptsNewSite(ext) ? SITE : OLD_SITE;
  // A brake on hammering, per caller address (a few tabs poll every 5 minutes, so this is far above normal use).
  if (!(await allow(`plan:ip:${clientIp(req)}`, 600, 600))) return reply(site, "free", { rateLimited: true }, 429);
  if (!paywallEnforced()) return reply(site, "pro", { enforced: false, keyValid: null });
  // No key, or one that can't be ours: they're on the free view.
  if (!/^hw_[0-9a-f]{48}$/.test(key)) return reply(site, "free", { enforced: true, keyValid: false });

  const db = createAdminClient();
  if (!db) return reply(site, "free", { enforced: true, keyValid: null }, 503);

  const hash = createHash("sha256").update(key).digest("hex");
  const { data: profile, error } = await db.from("profiles").select("id").eq("ingest_token_hash", hash).maybeSingle();
  if (error) return reply(site, "free", { enforced: true, keyValid: null }, 503);
  if (!profile) return reply(site, "free", { enforced: true, keyValid: false });

  // Lets the billing page say "your extension last checked in at…". Only written when it's a few minutes stale, to keep writes rare.
  await db
    .from("profiles")
    .update({ extension_seen_at: new Date().toISOString() })
    .eq("id", profile.id)
    .or(`extension_seen_at.is.null,extension_seen_at.lt.${new Date(Date.now() - 2 * 60_000).toISOString()}`)
    .then(() => null, () => null);

  const ent = await loadEntitlement(db, profile.id as string);
  return reply(site, ent.plan, { disabled: ent.disabled, enforced: ent.enforced, keyValid: true, billedPlan: ent.billedPlan, comped: ent.comped, holder: !!ent.holderAccess });
}
