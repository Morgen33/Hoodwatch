-- Tapped In security hardening (Dec 6, 2026). No rows are changed.
--
-- 1. Allowlist claims now read the claimer's X handle and X user ID from auth.identities (written only by Supabase Auth
--    from X's OAuth response), not auth.users.raw_user_meta_data. raw_user_meta_data is user_metadata, which any signed-in
--    user can overwrite with supabase.auth.updateUser({ data }), so it could be used to claim as someone else and replace
--    their wallet on a list.
-- 2. Signed-in users can no longer write their own profiles row directly. The app never did; the extension key is rotated
--    through rotate_ingest_token() and everything else is written by the server. This stops anyone setting their own
--    x_handle / x_user_id to another person's.
-- 3. Every SECURITY DEFINER function gets an empty search_path (the remaining ones used 'public'; all names are qualified).
-- 4. A small server-only rate limiter (used by the code redeem endpoint against code guessing).

-- 1. Claims: trusted X identity --------------------------------------------------------------------------------------
create or replace function public.claim_status(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare c public.claim_campaigns; v_host_handle text; v_id jsonb; v_handle text; v_xid text; v_count int; v_wallet text; v_chain text;
begin
  select * into c from public.claim_campaigns where slug = p_slug;
  if c.id is null then return jsonb_build_object('found', false); end if;
  select x_handle into v_host_handle from public.profiles where id = c.host_id;

  if auth.uid() is null then
    return jsonb_build_object('found', true, 'title', c.title, 'host', v_host_handle, 'open', c.is_open,
      'chain', c.chain, 'min_reactions', c.min_reactions, 'signed_in', false);
  end if;

  select i.identity_data into v_id from auth.identities i
   where i.user_id = auth.uid() and i.provider in ('x', 'twitter')
   order by i.last_sign_in_at desc nulls last limit 1;
  v_handle := coalesce(v_id->>'user_name', v_id->>'preferred_username');
  v_xid := coalesce(v_id->>'provider_id', v_id->>'sub');

  select count(*) into v_count from public.reactions r
   where v_xid is not null
     and r.host_id = c.host_id
     and (c.space_uuid is null or r.space_uuid = c.space_uuid)
     and (r.x_user_id = v_xid or lower(r.x_username) = lower(v_handle));

  select wallet, chain into v_wallet, v_chain from public.claims where campaign_id = c.id and x_user_id = v_xid;

  return jsonb_build_object('found', true, 'title', c.title, 'host', v_host_handle, 'open', c.is_open,
    'chain', c.chain, 'min_reactions', c.min_reactions, 'signed_in', true, 'handle', v_handle,
    'reactions', v_count, 'eligible', v_xid is not null and v_count >= c.min_reactions, 'wallet', v_wallet, 'wallet_chain', v_chain);
end $function$;

create or replace function public.submit_claim(p_slug text, p_wallet text, p_chain text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare s jsonb; c public.claim_campaigns; v_id jsonb; v_handle text; v_xid text;
begin
  if auth.uid() is null then raise exception 'sign in with X first'; end if;
  select i.identity_data into v_id from auth.identities i
   where i.user_id = auth.uid() and i.provider in ('x', 'twitter')
   order by i.last_sign_in_at desc nulls last limit 1;
  v_handle := coalesce(v_id->>'user_name', v_id->>'preferred_username');
  v_xid := coalesce(v_id->>'provider_id', v_id->>'sub');
  if v_xid is null then raise exception 'sign in with X first'; end if;

  s := public.claim_status(p_slug);
  if not (s->>'found')::boolean then raise exception 'campaign not found'; end if;
  if not (s->>'open')::boolean then raise exception 'claims are closed'; end if;
  if not (s->>'eligible')::boolean then raise exception 'not eligible yet'; end if;
  select * into c from public.claim_campaigns where slug = p_slug;
  if p_chain not in ('solana','ethereum','robinhood','bitcoin','sui','aptos','ton','cosmos') or (c.chain <> 'any' and c.chain <> p_chain) then
    raise exception 'wrong chain';
  end if;
  if not public.wallet_chain_ok(p_chain, p_wallet) then raise exception 'invalid % address', p_chain; end if;

  insert into public.claims (campaign_id, x_username, x_user_id, wallet, chain)
  values (c.id, v_handle, v_xid, p_wallet, p_chain)
  on conflict (campaign_id, x_user_id) do update set wallet = excluded.wallet, chain = excluded.chain, x_username = excluded.x_username, created_at = now();
  return jsonb_build_object('ok', true);
end $function$;

-- 2. Profiles are read-only to clients ----------------------------------------------------------------------------------
drop policy if exists "own profile update" on public.profiles;
revoke insert, update, delete, truncate on public.profiles from anon, authenticated;

-- 3. Empty search_path on the remaining SECURITY DEFINER functions ----------------------------------------------------
alter function public.ingest_participants(text, text, jsonb) set search_path = '';
alter function public.public_space_timeline(text) set search_path = '';
alter function public.tappedin_founding_taken() set search_path = '';
alter function public.tappedin_public_space_plan(text) set search_path = '';
alter function public.tappedin_public_space_plan_v2(text) set search_path = '';

-- 4. Server-only rate limiter --------------------------------------------------------------------------------------
create table if not exists public.rate_limits (
  bucket       text primary key,
  window_start timestamptz not null default now(),
  hits         integer not null default 0
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

-- Counts one hit in a fixed window. True if this hit is within the limit.
create or replace function public.rate_limit_hit(p_bucket text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare v_hits integer;
begin
  insert into public.rate_limits as r (bucket, window_start, hits)
  values (left(p_bucket, 200), now(), 1)
  on conflict (bucket) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;
  -- keep the table small
  if random() < 0.01 then delete from public.rate_limits where window_start < now() - interval '1 day'; end if;
  return v_hits <= p_max;
end $function$;
revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;
