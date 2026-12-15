-- Recorded from the applied Supabase migration 20260929025616 (ingest_backfill_names).
-- The original SQL is reproduced as applied to project gyspxodpxmpzxwskrbia.
create index if not exists reactions_host_xid_idx on public.reactions (host_id, x_user_id) where x_username is null;

drop function if exists public.ingest_events(text,text,text,jsonb,jsonb,boolean);

create function public.ingest_events(
  p_token text, p_space_id text, p_title text default null,
  p_reactions jsonb default '[]', p_occupancy jsonb default '[]', p_ended boolean default false,
  p_names jsonb default '[]'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_host uuid; v_space uuid; n_r int := 0; n_o int := 0; n_n int := 0;
begin
  if p_token is null or length(p_token) > 200 then raise exception 'bad token'; end if;
  select id into v_host from public.profiles
   where ingest_token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if v_host is null then raise exception 'invalid token'; end if;
  if p_space_id is null or p_space_id !~ '^[A-Za-z0-9_-]{5,40}$' then raise exception 'bad space id'; end if;
  p_names := coalesce(p_names, '[]');
  if jsonb_typeof(p_reactions) <> 'array' or jsonb_array_length(p_reactions) > 1000
     or jsonb_typeof(p_occupancy) <> 'array' or jsonb_array_length(p_occupancy) > 200
     or jsonb_typeof(p_names) <> 'array' or jsonb_array_length(p_names) > 2000 then
    raise exception 'batch too large';
  end if;

  insert into public.spaces (host_id, space_id, title)
  values (v_host, p_space_id, left(p_title, 200))
  on conflict (host_id, space_id) do update
    set title = coalesce(excluded.title, public.spaces.title),
        ended_at = null
  returning id into v_space;

  insert into public.reactions (space_uuid, host_id, x_username, x_display_name, x_user_id, emoji, reacted_at)
  select v_space, v_host,
         case when r.username ~ '^[A-Za-z0-9_]{1,15}$' then r.username end,
         left(r."displayName", 100), left(r."userId", 40), left(r.emoji, 32),
         coalesce(to_timestamp(r.ts / 1000.0), now())
    from jsonb_to_recordset(p_reactions) as r(username text, "displayName" text, "userId" text, emoji text, ts double precision)
   where r.emoji is not null and length(r.emoji) > 0;
  get diagnostics n_r = row_count;

  insert into public.occupancy_samples (space_uuid, host_id, listeners, total_participants, sampled_at)
  select v_space, v_host, o.listeners, o.total, coalesce(to_timestamp(o.ts / 1000.0), now())
    from jsonb_to_recordset(p_occupancy) as o(listeners int, total int, ts double precision)
   where o.listeners is not null and o.listeners >= 0;
  get diagnostics n_o = row_count;

  -- Fill in handles for any of this host's reactions that arrived with only an account id.
  with learned as (
    select distinct on (uid) uid, uname, dname from (
      select left(n."userId", 40) as uid, n.username as uname, left(n."displayName", 100) as dname
        from jsonb_to_recordset(p_names) as n("userId" text, username text, "displayName" text)
      union all
      select left(r."userId", 40), r.username, left(r."displayName", 100)
        from jsonb_to_recordset(p_reactions) as r("userId" text, username text, "displayName" text)
    ) x
    where uid is not null and uid <> '' and uname ~ '^[A-Za-z0-9_]{1,15}$'
  )
  update public.reactions t
     set x_username = l.uname, x_display_name = coalesce(t.x_display_name, l.dname)
    from learned l
   where t.host_id = v_host and t.x_username is null and t.x_user_id = l.uid;
  get diagnostics n_n = row_count;

  if p_ended then update public.spaces set ended_at = now() where id = v_space; end if;
  return jsonb_build_object('ok', true, 'space', v_space, 'reactions', n_r, 'occupancy', n_o, 'names_filled', n_n);
end $$;
revoke execute on function public.ingest_events(text,text,text,jsonb,jsonb,boolean,jsonb) from public;
grant execute on function public.ingest_events(text,text,text,jsonb,jsonb,boolean,jsonb) to anon, authenticated;
