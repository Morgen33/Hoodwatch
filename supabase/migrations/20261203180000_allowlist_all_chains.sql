-- Tapped In: let allowlists collect wallets from any chain, not just Solana and Ethereum.
-- Additive: it only widens two CHECK lists, adds one helper function, and replaces submit_claim so it accepts
-- the new chains. No rows are touched. Existing Solana / Ethereum / "any" allowlists and claims keep working
-- exactly as before ("any" now means any supported chain).
--
-- "ethereum" stands for every EVM chain (Base, Arbitrum, Optimism, Polygon, Avalanche, BNB, ApeChain, Abstract...),
-- since they all share one 0x address.

-- 1) Which chains a claim page can ask for, and which chain a stored claim can be on.
alter table public.claim_campaigns drop constraint if exists claim_campaigns_chain_check;
alter table public.claim_campaigns add constraint claim_campaigns_chain_check
  check (chain in ('any','solana','ethereum','bitcoin','sui','aptos','ton','cosmos'));

alter table public.claims drop constraint if exists claims_chain_check;
alter table public.claims add constraint claims_chain_check
  check (chain in ('solana','ethereum','bitcoin','sui','aptos','ton','cosmos'));

-- 2) Shape check per chain. The app also verifies Bitcoin and Cosmos checksums before it gets here.
create or replace function public.wallet_chain_ok(p_chain text, p_wallet text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_chain
    when 'solana'   then p_wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'
    when 'ethereum' then p_wallet ~ '^0x[0-9a-fA-F]{40}$'
    when 'bitcoin'  then p_wallet ~ '^([13][1-9A-HJ-NP-Za-km-z]{25,34}|bc1[qp][02-9ac-hj-np-z]{38,58})$'
    when 'sui'      then p_wallet ~ '^0x[0-9a-fA-F]{64}$'
    when 'aptos'    then p_wallet ~ '^0x[0-9a-fA-F]{32,64}$'
    when 'ton'      then p_wallet ~ '^((EQ|UQ|kQ|0Q)[A-Za-z0-9_+/-]{46}|-?[0-9]:[0-9a-fA-F]{64})$'
    when 'cosmos'   then p_wallet ~ '^[a-z]{2,12}1[02-9ac-hj-np-z]{38}([02-9ac-hj-np-z]{20})?$'
                         and p_wallet !~ '^(bc|tb|bcrt)1'
    else false
  end;
$$;

-- 3) Same function as before, now checking the wallet against whichever chain was chosen.
create or replace function public.submit_claim(p_slug text, p_wallet text, p_chain text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare s jsonb; c public.claim_campaigns; v_meta jsonb; v_handle text; v_xid text;
begin
  if auth.uid() is null then raise exception 'sign in with X first'; end if;
  s := public.claim_status(p_slug);
  if not (s->>'found')::boolean then raise exception 'campaign not found'; end if;
  if not (s->>'open')::boolean then raise exception 'claims are closed'; end if;
  if not (s->>'eligible')::boolean then raise exception 'not eligible yet'; end if;
  select * into c from public.claim_campaigns where slug = p_slug;
  if p_chain not in ('solana','ethereum','bitcoin','sui','aptos','ton','cosmos') or (c.chain <> 'any' and c.chain <> p_chain) then
    raise exception 'wrong chain';
  end if;
  if not public.wallet_chain_ok(p_chain, p_wallet) then raise exception 'invalid % address', p_chain; end if;

  select raw_user_meta_data into v_meta from auth.users where id = auth.uid();
  v_handle := coalesce(v_meta->>'user_name', v_meta->>'preferred_username');
  v_xid := coalesce(v_meta->>'provider_id', v_meta->>'sub');

  insert into public.claims (campaign_id, x_username, x_user_id, wallet, chain)
  values (c.id, v_handle, v_xid, p_wallet, p_chain)
  on conflict (campaign_id, x_user_id) do update set wallet = excluded.wallet, chain = excluded.chain, created_at = now();
  return jsonb_build_object('ok', true);
end $function$;
