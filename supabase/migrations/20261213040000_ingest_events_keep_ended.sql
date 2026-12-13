-- Tapped In: an ended Space stays ended. Function definition only; no rows are changed.
-- A later write without X saying the Space is live ('Running') no longer clears ended_at, and the extension's
-- "ended" signal keeps the first end time instead of moving it.
CREATE OR REPLACE FUNCTION public.ingest_events(p_token text, p_space_id text, p_title text DEFAULT NULL::text, p_reactions jsonb DEFAULT '[]'::jsonb, p_occupancy jsonb DEFAULT '[]'::jsonb, p_ended boolean DEFAULT false, p_names jsonb DEFAULT '[]'::jsonb, p_meta jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        -- Ended stays ended: a late write (names, retried reactions, a stale tab) never reopens a Space.
        -- Only X itself saying the Space is live again ('Running', e.g. you rejoined) starts a new session.
        ended_at = case when p_meta->>'state' = 'Ended' then coalesce(public.spaces.ended_at, now())
                        when p_meta->>'state' = 'Running' then null
                        else public.spaces.ended_at end
  returning id into v_space;
  perform public.ingest_meta_merge(v_space, p_meta);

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

  if p_ended then update public.spaces set ended_at = coalesce(ended_at, now()) where id = v_space; end if;
  return jsonb_build_object('ok', true, 'space', v_space, 'reactions', n_r, 'occupancy', n_o, 'names_filled', n_n);
end $function$;
