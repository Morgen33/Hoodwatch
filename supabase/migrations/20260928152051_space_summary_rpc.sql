-- Recorded from the applied Supabase migration 20260928152051 (space_summary_rpc).
-- The original SQL is reproduced as applied to project gyspxodpxmpzxwskrbia.
-- Aggregates for one Space. SECURITY INVOKER: RLS limits it to the caller's own Spaces.
create function public.space_summary(p_space uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with r as (
    select * from public.reactions where space_uuid = p_space
  ),
  bounds as (
    select min(reacted_at) as t0, max(reacted_at) as t1 from r
  ),
  step as (
    -- ~60 buckets, at least 1 minute each
    select greatest(60, ceil(extract(epoch from (t1 - t0)) / 60.0))::int as secs, t0 from bounds
  ),
  board as (
    select lower(x_username) as u, max(x_username) as username, max(x_display_name) as display_name,
           count(*) as total, jsonb_object_agg_strict(null, null) as _x
      from r where x_username is not null group by lower(x_username)
  ),
  board_emojis as (
    select lower(x_username) as u, jsonb_object_agg(emoji, n order by n desc) as emojis
      from (select x_username, emoji, count(*) n from r where x_username is not null group by 1, 2) e
     group by lower(x_username)
  ),
  emojis as (
    select emoji, count(*) as n from r group by emoji order by n desc limit 12
  ),
  timeline as (
    select s.t0 + make_interval(secs => (floor(extract(epoch from (r.reacted_at - s.t0)) / s.secs) * s.secs)) as bucket,
           count(*) as n
      from r, step s group by 1 order by 1
  ),
  occ as (
    select sampled_at, listeners from public.occupancy_samples where space_uuid = p_space order by sampled_at
  )
  select jsonb_build_object(
    'total', (select count(*) from r),
    'unique', (select count(*) from board),
    'bucket_secs', (select secs from step),
    'leaderboard', coalesce((select jsonb_agg(jsonb_build_object('username', b.username, 'display_name', b.display_name,
                              'total', b.total, 'emojis', be.emojis) order by b.total desc)
                             from (select * from board order by total desc limit 200) b join board_emojis be using (u)), '[]'),
    'emojis', coalesce((select jsonb_agg(jsonb_build_object('emoji', emoji, 'n', n) order by n desc) from emojis), '[]'),
    'timeline', coalesce((select jsonb_agg(jsonb_build_object('t', bucket, 'n', n) order by bucket) from timeline), '[]'),
    'occupancy', coalesce((select jsonb_agg(jsonb_build_object('t', sampled_at, 'n', listeners) order by sampled_at) from occ), '[]')
  );
$$;
revoke execute on function public.space_summary(uuid) from public, anon;
grant execute on function public.space_summary(uuid) to authenticated;
