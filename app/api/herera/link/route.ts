import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { signatureValid } from "@/lib/herera/chain";
import { LINK_MESSAGE_TTL_MS, isTeamWallet, linkMessage } from "@/lib/herera/config";
import { HerEraError, refreshHolder } from "@/lib/herera/holder";
import { allow } from "@/lib/ratelimit";

// Links a wallet to the signed-in host after checking they signed our message with it. No transaction, no gas.
// One wallet per account, and one account per wallet.
export async function POST(req: Request) {
  const { user } = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!(await allow(`herera-link:${user.id}`, 12, 3600))) return NextResponse.json({ error: "Too many tries. Wait a bit and try again." }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const address = String(body.address ?? "").trim().toLowerCase();
  const signature = String(body.signature ?? "").trim();
  const issuedAt = String(body.issuedAt ?? "");

  if (!/^0x[0-9a-f]{40}$/.test(address)) return NextResponse.json({ error: "That isn't an Ethereum address." }, { status: 400 });
  if (isTeamWallet(address)) return NextResponse.json({ error: "That wallet is a team or mint wallet, so it can't unlock Tapped In." }, { status: 400 });
  if (!/^0x[0-9a-fA-F]+$/.test(signature)) return NextResponse.json({ error: "Missing or malformed signature." }, { status: 400 });
  const age = Date.now() - +new Date(issuedAt);
  if (!(age >= -60_000 && age < LINK_MESSAGE_TTL_MS)) {
    return NextResponse.json({ error: "That signature expired. Sign again." }, { status: 400 });
  }
  if (!(await signatureValid(address, linkMessage(user.id, address, issuedAt), signature))) {
    return NextResponse.json({ error: "The signature doesn't match that wallet. Sign with the wallet you pasted." }, { status: 400 });
  }

  const db = createAdminClient();
  if (!db) return NextResponse.json({ error: "HER ERA verification isn't switched on yet. Check back soon." }, { status: 503 });

  const { data: byAddress } = await db.from("her_era_wallets").select("user_id").eq("address", address).maybeSingle();
  if (byAddress && byAddress.user_id !== user.id) {
    return NextResponse.json({ error: "That wallet is already linked to another Tapped In account." }, { status: 409 });
  }
  const { data: byUser } = await db.from("her_era_wallets").select("address").eq("user_id", user.id).maybeSingle();
  if (byUser && byUser.address !== address) {
    return NextResponse.json({ error: "You already have a wallet linked. Remove it first if you want to use a different one." }, { status: 409 });
  }
  const { error } = await db.from("her_era_wallets").upsert({ address, user_id: user.id, verified_at: new Date().toISOString() }, { onConflict: "address" });
  if (error) return NextResponse.json({ error: "Couldn't save that wallet. Try again in a minute." }, { status: 500 });

  try {
    const r = await refreshHolder(user.id);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    const msg = e instanceof HerEraError ? e.message : "Linked, but couldn't read the chain just now. It'll update shortly.";
    return NextResponse.json({ ok: true, warning: msg });
  }
}

export async function DELETE(req: Request) {
  const { user } = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const address = String(new URL(req.url).searchParams.get("address") ?? "").toLowerCase();
  const db = createAdminClient();
  if (!db) return NextResponse.json({ error: "Not switched on yet." }, { status: 503 });
  await db.from("her_era_wallets").delete().eq("address", address).eq("user_id", user.id);
  await refreshHolder(user.id).catch(() => null);
  return NextResponse.json({ ok: true });
}
