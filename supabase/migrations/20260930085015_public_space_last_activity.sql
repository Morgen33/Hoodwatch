-- Recorded from the applied Supabase migration 20260930085015 (public_space_last_activity).
-- The original SQL is reproduced as applied to project gyspxodpxmpzxwskrbia.
create or replace function public.public_space(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (
    select sp.*, p.x_handle as host_handle, p.display_name as host_name, p.avatar_url as host_avatar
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
  em as (select emoji, count(*) n, count(distinct lower(x_username)) people from r group by emoji),
  act as (
    select greatest(
      (select max(reacted_at) from r),
      (select max(o.sampled_at) from public.occupancy_samples o join s on o.space_uuid = s.id),
      (select started_at from s)) as last_activity
  )
  select case when not exists (select 1 from s) then jsonb_build_object('found', false) else
    jsonb_build_object(
      'found', true,
      'title', (select title from s),
      'space_id', (select space_id from s),
      'started_at', (select started_at from s),
      'ended_at', (select ended_at from s),
      'last_activity', (select last_activity from act),
      'live', (select ended_at is null from s) and (select last_activity from act) > now() - interval '10 minutes',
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
