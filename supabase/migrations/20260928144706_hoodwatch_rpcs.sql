-- Recorded from the applied Supabase migration 20260928144706 (hoodwatch_rpcs).
-- The original SQL is reproduced as applied to project gyspxodpxmpzxwskrbia.
-- ===== Extension token =====
create function public.rotate_ingest_token() returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  v_token := 'hw_' || encode(extensions.gen_random_bytes(24), 'hex');
  update public.profiles set ingest_token_hash = encode(extensions.digest(v_token, 'sha256'), 'hex')
   where id = auth.uid();
  return v_token;
end $$;
revoke execute on function public.rotate_ingest_token() from public, anon;
grant execute on function public.rotate_ingest_token() to authenticated;

-- ===== Ingest from the extension (token-authed, callable with the publishable key) =====
create function public.ingest_events(
  p_token text, p_space_id text, p_title text default null,
  p_reactions jsonb default '[]', p_occupancy jsonb default '[]', p_ended boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_host uuid; v_space uuid; n_r int := 0; n_o int := 0;
begin
  if p_token is null or length(p_token) > 200 then raise exception 'bad token'; end if;
  select id into v_host from public.profiles
   where ingest_token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if v_host is null then raise exception 'invalid token'; end if;
  if p_space_id is null or p_space_id !~ '^[A-Za-z0-9_-]{5,40}$' then raise exception 'bad space id'; end if;
  if jsonb_typeof(p_reactions) <> 'array' or jsonb_array_length(p_reactions) > 1000
     or jsonb_typeof(p_occupancy) <> 'array' or jsonb_array_length(p_occupancy) > 200 then
    raise exception 'batch too large';
  end if;

  insert into public.spaces (host_id, space_id, title)
  values (v_host, p_space_id, left(p_title, 200))
  on conflict (host_id, space_id) do update
    set title = coalesce(excluded.title, public.spaces.title),
        ended_at = null
  returning id into v_space;

  insert into public.reactions (space_uuid, host_id, x_username, x_display_name, x_user_id, emoji, reacted_at)
  select v_space, v_host, left(r.username, 50), left(r."displayName", 100), left(r."userId", 40), left(r.emoji, 32),
         coalesce(to_timestamp(r.ts / 1000.0), now())
    from jsonb_to_recordset(p_reactions) as r(username text, "displayName" text, "userId" text, emoji text, ts double precision)
   where r.emoji is not null and length(r.emoji) > 0;
  get diagnostics n_r = row_count;

  insert into public.occupancy_samples (space_uuid, host_id, listeners, total_participants, sampled_at)
  select v_space, v_host, o.listeners, o.total, coalesce(to_timestamp(o.ts / 1000.0), now())
    from jsonb_to_recordset(p_occupancy) as o(listeners int, total int, ts double precision)
   where o.listeners is not null and o.listeners >= 0;
  get diagnostics n_o = row_count;

  if p_ended then update public.spaces set ended_at = now() where id = v_space; end if;
  return jsonb_build_object('ok', true, 'space', v_space, 'reactions', n_r, 'occupancy', n_o);
end $$;
revoke execute on function public.ingest_events(text,text,text,jsonb,jsonb,boolean) from public;
grant execute on function public.ingest_events(text,text,text,jsonb,jsonb,boolean) to anon, authenticated;

-- ===== Verifiable giveaway draw =====
-- winner = entrants[ sha256(seed || ':' || sorted handles joined by ',') mod n ]
create function public.draw_giveaway(p_space uuid, p_emoji text default null, p_min int default 1, p_exclude_winners boolean default true)
returns public.giveaways
language plpgsql security definer set search_path = '' as $$
declare v_host uuid; v_entrants text[]; v_seed text; v_n int; v_idx bigint; v_row public.giveaways;
begin
  select host_id into v_host from public.spaces where id = p_space;
  if v_host is null or v_host <> auth.uid() then raise exception 'not your space'; end if;

  select array_agg(u order by u) into v_entrants from (
    select lower(x_username) as u from public.reactions
     where space_uuid = p_space and x_username is not null
       and (p_emoji is null or p_emoji = '' or emoji = p_emoji)
     group by lower(x_username)
    having count(*) >= greatest(p_min, 1)
  ) t
  where not p_exclude_winners or u not in (
    select lower(winner_username) from public.giveaways where space_uuid = p_space and winner_username is not null
  );

  v_n := coalesce(array_length(v_entrants, 1), 0);
  if v_n = 0 then raise exception 'no eligible entrants'; end if;

  v_seed := encode(extensions.gen_random_bytes(16), 'hex');
  v_idx := ('x' || substr(encode(extensions.digest(v_seed || ':' || array_to_string(v_entrants, ','), 'sha256'), 'hex'), 1, 12))::bit(48)::bigint % v_n;

  insert into public.giveaways (space_uuid, host_id, emoji_filter, min_reactions, entrants, winner_username, seed)
  values (p_space, v_host, nullif(p_emoji, ''), greatest(p_min, 1), to_jsonb(v_entrants), v_entrants[v_idx + 1], v_seed)
  returning * into v_row;
  return v_row;
end $$;
revoke execute on function public.draw_giveaway(uuid,text,int,boolean) from public, anon;
grant execute on function public.draw_giveaway(uuid,text,int,boolean) to authenticated;

-- ===== Wallet claims =====
create function public.claim_status(p_slug text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.claim_campaigns; v_host_handle text; v_meta jsonb; v_handle text; v_xid text; v_count int; v_wallet text; v_chain text;
begin
  select * into c from public.claim_campaigns where slug = p_slug;
  if c.id is null then return jsonb_build_object('found', false); end if;
  select x_handle into v_host_handle from public.profiles where id = c.host_id;

  if auth.uid() is null then
    return jsonb_build_object('found', true, 'title', c.title, 'host', v_host_handle, 'open', c.is_open,
      'chain', c.chain, 'min_reactions', c.min_reactions, 'signed_in', false);
  end if;

  select raw_user_meta_data into v_meta from auth.users where id = auth.uid();
  v_handle := coalesce(v_meta->>'user_name', v_meta->>'preferred_username');
  v_xid := coalesce(v_meta->>'provider_id', v_meta->>'sub');

  select count(*) into v_count from public.reactions r
   where r.host_id = c.host_id
     and (c.space_uuid is null or r.space_uuid = c.space_uuid)
     and (r.x_user_id = v_xid or lower(r.x_username) = lower(v_handle));

  select wallet, chain into v_wallet, v_chain from public.claims where campaign_id = c.id and x_user_id = v_xid;

  return jsonb_build_object('found', true, 'title', c.title, 'host', v_host_handle, 'open', c.is_open,
    'chain', c.chain, 'min_reactions', c.min_reactions, 'signed_in', true, 'handle', v_handle,
    'reactions', v_count, 'eligible', v_count >= c.min_reactions, 'wallet', v_wallet, 'wallet_chain', v_chain);
end $$;
revoke execute on function public.claim_status(text) from public;
grant execute on function public.claim_status(text) to anon, authenticated;

create function public.submit_claim(p_slug text, p_wallet text, p_chain text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s jsonb; c public.claim_campaigns; v_meta jsonb; v_handle text; v_xid text;
begin
  if auth.uid() is null then raise exception 'sign in with X first'; end if;
  s := public.claim_status(p_slug);
  if not (s->>'found')::boolean then raise exception 'campaign not found'; end if;
  if not (s->>'open')::boolean then raise exception 'claims are closed'; end if;
  if not (s->>'eligible')::boolean then raise exception 'not eligible yet'; end if;
  select * into c from public.claim_campaigns where slug = p_slug;
  if p_chain not in ('solana','ethereum') or (c.chain <> 'any' and c.chain <> p_chain) then raise exception 'wrong chain'; end if;
  if p_chain = 'ethereum' and p_wallet !~ '^0x[0-9a-fA-F]{40}$' then raise exception 'invalid ethereum address'; end if;
  if p_chain = 'solana' and p_wallet !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' then raise exception 'invalid solana address'; end if;

  select raw_user_meta_data into v_meta from auth.users where id = auth.uid();
  v_handle := coalesce(v_meta->>'user_name', v_meta->>'preferred_username');
  v_xid := coalesce(v_meta->>'provider_id', v_meta->>'sub');

  insert into public.claims (campaign_id, x_username, x_user_id, wallet, chain)
  values (c.id, v_handle, v_xid, p_wallet, p_chain)
  on conflict (campaign_id, x_user_id) do update set wallet = excluded.wallet, chain = excluded.chain, created_at = now();
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.submit_claim(text,text,text) from public, anon;
grant execute on function public.submit_claim(text,text,text) to authenticated;
