-- Recorded from the applied Supabase migration 20260930092531 (space_host_and_title_from_x).
-- The original SQL is reproduced as applied to project gyspxodpxmpzxwskrbia.
alter table public.spaces
  add column x_host_handle text,
  add column x_host_name text,
  add column x_host_avatar text;

drop function if exists public.ingest_events(text,text,text,jsonb,jsonb,boolean,jsonb);

create function public.ingest_events(
  p_token text, p_space_id text, p_title text default null,
  p_reactions jsonb default '[]', p_occupancy jsonb default '[]', p_ended boolean default false,
  p_names jsonb default '[]', p_meta jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_host uuid; v_space uuid; n_r int := 0; n_o int := 0; n_n int := 0;
  v_title text; v_hh text; v_hn text; v_ha text;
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

  -- Real title/host from X's Space info wins over the tab-title guess.
  v_title := left(nullif(trim(coalesce(p_meta->>'title', p_title)), ''), 200);
  v_hh := case when p_meta->>'host_handle' ~ '^[A-Za-z0-9_]{1,15}$' then p_meta->>'host_handle' end;
  v_hn := left(p_meta->>'host_name', 100);
  v_ha := case when p_meta->>'host_avatar' ~ '^https://pbs\.twimg\.com/' then left(p_meta->>'host_avatar', 300) end;

  insert into public.spaces (host_id, space_id, title, x_host_handle, x_host_name, x_host_avatar)
  values (v_host, p_space_id, v_title, v_hh, v_hn, v_ha)
  on conflict (host_id, space_id) do update
    set title = case when p_meta ? 'title' and excluded.title is not null then excluded.title
                     else coalesce(public.spaces.title, excluded.title) end,
        x_host_handle = coalesce(excluded.x_host_handle, public.spaces.x_host_handle),
        x_host_name = coalesce(excluded.x_host_name, public.spaces.x_host_name),
        x_host_avatar = coalesce(excluded.x_host_avatar, public.spaces.x_host_avatar),
        ended_at = case when p_meta->>'state' = 'Ended' then coalesce(public.spaces.ended_at, now()) else null end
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
revoke execute on function public.ingest_events(text,text,text,jsonb,jsonb,boolean,jsonb,jsonb) from public;
grant execute on function public.ingest_events(text,text,text,jsonb,jsonb,boolean,jsonb,jsonb) to anon, authenticated;

-- Public page: show the Space's real host; fall back to the account that tracked it.
create or replace function public.public_space(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (
    select sp.*,
           coalesce(sp.x_host_handle, p.x_handle) as host_handle,
           case when sp.x_host_handle is not null then sp.x_host_name else p.display_name end as host_name,
           case when sp.x_host_handle is not null then sp.x_host_avatar else p.avatar_url end as host_avatar
      from public.spaces sp join public.profiles p on p.id = sp.host_id
     where sp.share_slug = p_slug and sp.share_public
  ),
  r as (select re.* from public.reactions re join s on re.space_uuid = s.id),
  board as (
    select lower(x_username) u, max(x_username) username, max(x_display_name) display_name, count(*) total
      from r where x_username is not null group by lower(x_username)
  ),
  be as (
    select u, jsonb_object_agg(emoji, n) emojis
      from (select lower(x_username) u, emoji, count(*) n from r where x_username is not null group by 1, 2) e group by u
  ),
  em as (select emoji, count(*) n, count(distinct lower(x_username)) people from r group by emoji)
  select case when not exists (select 1 from s) then jsonb_build_object('found', false) else
    jsonb_build_object(
      'found', true,
      'title', (select title from s),
      'space_id', (select space_id from s),
      'started_at', (select started_at from s),
      'ended_at', (select ended_at from s),
      'last_activity', (select last_activity_at from s),
      'live', (select ended_at is null and last_activity_at > now() - interval '10 minutes' from s),
      'peak_listeners', (select peak_listeners from s),
      'host', (select jsonb_build_object('handle', host_handle, 'name', host_name, 'avatar', host_avatar) from s),
      'total', (select count(*) from r),
      'unique', (select count(*) from board),
      'emojis', coalesce((select jsonb_agg(jsonb_build_object('emoji', emoji, 'n', n, 'people', people) order by n desc) from em), '[]'),
      'leaderboard', coalesce((select jsonb_agg(jsonb_build_object('username', b.username, 'display_name', b.display_name,
                     'total', b.total, 'emojis', be.emojis) order by b.total desc, b.username)
                     from (select * from board order by total desc limit 500) b join be using (u)), '[]')
    ) end;
$$;
