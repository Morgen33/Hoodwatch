-- Recorded from the applied Supabase migration 20260930092644 (ingest_calls_meta_merge).
-- The original SQL is reproduced as applied to project gyspxodpxmpzxwskrbia.
do $$ declare def text; begin
  select pg_get_functiondef('public.ingest_events(text,text,text,jsonb,jsonb,boolean,jsonb,jsonb)'::regprocedure) into def;
  if position('ingest_meta_merge' in def) = 0 then
    def := replace(def, 'returning id into v_space;', 'returning id into v_space;
  perform public.ingest_meta_merge(v_space, p_meta);');
    execute def;
  end if;
end $$;

-- Analytics for one Space. Visible to the Space's owner, or anyone if the Space is shared publicly.
create or replace function public.space_analytics(p_space uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare sp public.spaces; v jsonb; t0 timestamptz; t1 timestamptz; mins numeric;
begin
  select * into sp from public.spaces where id = p_space;
  if sp.id is null or not (sp.host_id = auth.uid() or sp.share_public) then return null; end if;

  t0 := coalesce(to_timestamp((sp.x_meta->>'x_started_at')::numeric / 1000), sp.started_at);
  t1 := coalesce(to_timestamp((sp.x_meta->>'x_ended_at')::numeric / 1000), sp.ended_at, sp.last_activity_at, now());
  mins := greatest(1, extract(epoch from (t1 - t0)) / 60.0);

  with r as (select * from public.reactions where space_uuid = p_space),
  people as (select lower(x_username) u, count(*) n from r where x_username is not null group by 1),
  per_min as (select date_trunc('minute', reacted_at) m, count(*) n from r group by 1),
  prior as (
    select distinct lower(x_username) u from public.reactions pr
     where pr.host_id = sp.host_id and pr.space_uuid <> p_space and pr.reacted_at < t0 and pr.x_username is not null
  ),
  top10 as (select coalesce(sum(n), 0) s from (select n from people order by n desc limit 10) x)
  select jsonb_build_object(
    'started_at', t0,
    'ended_at', case when sp.ended_at is not null or sp.x_meta ? 'x_ended_at' then t1 end,
    'duration_min', round(mins),
    'reactions_per_min', round((select count(*) from r) / mins, 1),
    'engagement_rate', case when sp.peak_listeners > 0 then round(100.0 * (select count(*) from people) / sp.peak_listeners, 1) end,
    'avg_per_reactor', case when (select count(*) from people) > 0 then round((select count(*) from r)::numeric / (select count(*) from people), 1) end,
    'peak_minute', (select jsonb_build_object('at', m, 'n', n) from per_min order by n desc, m limit 1),
    'returning_reactors', (select count(*) from people p where p.u in (select u from prior)),
    'new_reactors', (select count(*) from people p where p.u not in (select u from prior)),
    'top10_share', case when (select count(*) from r) > 0 then round(100.0 * (select s from top10) / (select count(*) from r), 1) end,
    'cohosts', coalesce(sp.x_meta->'cohosts', '[]'),
    'speakers', coalesce(sp.x_meta->'speakers', '[]'),
    'total_live_listeners', sp.x_meta->'total_live_listeners',
    'total_replay_watched', sp.x_meta->'total_replay_watched',
    'replay_available', sp.x_meta->'replay_available',
    'host', jsonb_build_object('handle', sp.x_host_handle, 'name', sp.x_host_name, 'avatar', sp.x_host_avatar)
  ) into v;
  return v;
end $$;
revoke execute on function public.space_analytics(uuid) from public;
grant execute on function public.space_analytics(uuid) to anon, authenticated;

-- expose the Space uuid on the public payload so the public page can fetch analytics
create or replace function public.public_space_id(p_slug text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.spaces where share_slug = p_slug and share_public;
$$;
revoke execute on function public.public_space_id(text) from public;
grant execute on function public.public_space_id(text) to anon, authenticated;
