
-- Account disable switch, plan check in SQL, and giveaway plan gate. (Tapped In, Dec 15 2026)
alter table public.subscriptions add column if not exists past_due_since timestamptz;
alter table public.profiles
  add column if not exists disabled boolean not null default false,
  add column if not exists disabled_at timestamptz,
  add column if not exists disabled_reason text;

create or replace function public.tappedin_account_disabled(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $f$
  select coalesce((select disabled from public.profiles where id = p_user), false)
$f$;
revoke all on function public.tappedin_account_disabled(uuid) from public, anon, authenticated;

-- Same rules as lib/billing/access.ts: comped, or live status inside its window, or a HER ERA holder. Disabled accounts never.
create or replace function public.tappedin_has_plan(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $f$
  select case
    when p_user is null then false
    when coalesce((select disabled from public.profiles where id = p_user), false) then false
    else (
      coalesce((
        select true from public.subscriptions s
         where s.user_id = p_user
           and (s.comped
                or (s.status = 'trialing' and (s.trial_end is null or s.trial_end > now()))
                or (s.status = 'active' and (s.current_period_end is null or s.current_period_end > now() - interval '1 day'))
                or (s.status = 'past_due' and coalesce(s.past_due_since, s.updated_at) > now() - interval '3 days'))
      ), false)
      or exists (select 1 from public.her_era_access a where a.user_id = p_user and a.access_plan in ('host', 'pro'))
    )
  end
$f$;
revoke all on function public.tappedin_has_plan(uuid) from public, anon, authenticated;

-- Admin only (service_role): run from the Supabase SQL editor. select public.admin_set_disabled('somehandle', true, 'trial abuse');
create or replace function public.admin_set_disabled(p_handle text, p_disabled boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare n int;
begin
  update public.profiles
     set disabled = p_disabled,
         disabled_at = case when p_disabled then now() else null end,
         disabled_reason = case when p_disabled then left(p_reason, 300) else null end
   where lower(x_handle) = lower(ltrim(trim(p_handle), '@'));
  get diagnostics n = row_count;
  return jsonb_build_object('updated', n, 'handle', ltrim(trim(p_handle), '@'), 'disabled', p_disabled);
end $f$;
revoke all on function public.admin_set_disabled(text, boolean, text) from public, anon, authenticated;
grant execute on function public.admin_set_disabled(text, boolean, text) to service_role;

-- Giveaways are a paid feature: check on the server, not just in the page.
create or replace function public.draw_giveaway(p_space uuid, p_emoji text default null, p_min integer default 1, p_exclude_winners boolean default true)
returns public.giveaways language plpgsql security definer set search_path to '' as $function$
declare v_host uuid; v_entrants text[]; v_seed text; v_n int; v_idx bigint; v_row public.giveaways;
begin
  select host_id into v_host from public.spaces where id = p_space;
  if v_host is null or v_host <> auth.uid() then raise exception 'not your space'; end if;
  if not public.tappedin_has_plan(v_host) then raise exception 'giveaways come with the Tapped In plan'; end if;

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
end $function$;

CREATE OR REPLACE FUNCTION public.ingest_participants(p_token text, p_space_id text, p_participants jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
      declare
        v_host  uuid;
        v_space uuid;
        v_n     integer := 0;
      begin
        -- Same key check as ingest_events: SHA-256 hex via extensions.digest, stored on profiles.ingest_token_hash (text).
        if p_token is null or char_length(p_token) < 8 or char_length(p_token) > 200 then
          raise exception 'invalid token';
        end if;
        if p_space_id is null or p_space_id !~ '^[A-Za-z0-9_-]{5,40}$' then
          raise exception 'bad space id';
        end if;
        if p_participants is null or jsonb_typeof(p_participants) <> 'array' then
          return 0;
        end if;

        select id into v_host from public.profiles
         where ingest_token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
        if v_host is null then
          raise exception 'invalid token';
        end if;

        if public.tappedin_account_disabled(v_host) then raise exception 'account disabled'; end if;

        select id into v_space from public.spaces where host_id = v_host and space_id = p_space_id limit 1;
        if v_space is null then
          return 0;
        end if;

        with incoming as (
          select
            left(e->>'key', 80) as k,
            nullif(left(e->>'id', 32), '') as xid,
            nullif(left(e->>'pid', 64), '') as pid,
            case when (e->>'handle') ~ '^[A-Za-z0-9_]{1,15}$' then e->>'handle' end as handle,
            nullif(left(e->>'name', 100), '') as nm,
            case when (e->>'avatar') ~ '^https://' then left(e->>'avatar', 500) end as avatar,
            case when e->>'role' in ('host', 'cohost', 'speaker', 'listener') then e->>'role' else 'listener' end as role,
            case when (e->>'joined') ~ '^[0-9]{10,14}$' then to_timestamp((e->>'joined')::bigint / 1000.0) end as joined
          from jsonb_array_elements(p_participants) with ordinality as t(e, i)
          where jsonb_typeof(e) = 'object' and coalesce(e->>'key', '') <> '' and t.i <= 2000
        ), dedup as (
          select k, max(xid) as xid, max(pid) as pid, max(handle) as handle, max(nm) as nm, max(avatar) as avatar,
                 (array_agg(role order by case role when 'host' then 4 when 'cohost' then 3 when 'speaker' then 2 else 1 end desc))[1] as role,
                 min(joined) as joined
          from incoming group by k
        )
        insert into public.space_participants as sp
          (space_uuid, host_id, participant_key, x_user_id, periscope_id, handle, display_name, avatar_url, role, joined_at)
        select v_space, v_host, k, xid, pid, handle, nm, avatar, role, joined from dedup
        on conflict (space_uuid, participant_key) do update set
          x_user_id    = coalesce(excluded.x_user_id, sp.x_user_id),
          periscope_id = coalesce(excluded.periscope_id, sp.periscope_id),
          handle       = coalesce(excluded.handle, sp.handle),
          display_name = coalesce(excluded.display_name, sp.display_name),
          avatar_url   = coalesce(excluded.avatar_url, sp.avatar_url),
          role = case when (case excluded.role when 'host' then 4 when 'cohost' then 3 when 'speaker' then 2 else 1 end)
                         > (case sp.role when 'host' then 4 when 'cohost' then 3 when 'speaker' then 2 else 1 end)
                      then excluded.role else sp.role end,
          joined_at = least(coalesce(sp.joined_at, excluded.joined_at), coalesce(excluded.joined_at, sp.joined_at)),
          last_seen = now();
        get diagnostics v_n = row_count;
        return v_n;
      end
      $function$
;
