-- Recorded from the applied Supabase migration 20260930092627 (space_meta_and_analytics).
-- The original SQL is reproduced as applied to project gyspxodpxmpzxwskrbia.
alter table public.spaces add column x_meta jsonb not null default '{}';

-- Keep X's Space info (co-hosts, speakers, X's own counts). Size-capped, known keys only.
create or replace function public._clean_meta(p jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 40000 then '{}'::jsonb else
    jsonb_strip_nulls(jsonb_build_object(
      'cohosts', (select jsonb_agg(x) from (select x from jsonb_array_elements(case when jsonb_typeof(p->'cohosts')='array' then p->'cohosts' else '[]' end) x
                   where x->>'handle' ~ '^[A-Za-z0-9_]{1,15}$' limit 60) t),
      'speakers', (select jsonb_agg(x) from (select x from jsonb_array_elements(case when jsonb_typeof(p->'speakers')='array' then p->'speakers' else '[]' end) x
                   where x->>'handle' ~ '^[A-Za-z0-9_]{1,15}$' limit 60) t),
      'total_live_listeners', case when jsonb_typeof(p->'total_live_listeners')='number' then p->'total_live_listeners' end,
      'total_replay_watched', case when jsonb_typeof(p->'total_replay_watched')='number' then p->'total_replay_watched' end,
      'replay_available', case when jsonb_typeof(p->'replay_available')='boolean' then p->'replay_available' end,
      'x_started_at', case when jsonb_typeof(p->'x_started_at')='number' then p->'x_started_at' end,
      'x_ended_at', case when jsonb_typeof(p->'x_ended_at')='number' then p->'x_ended_at' end,
      'participants_total', case when jsonb_typeof(p->'participants_total')='number' then p->'participants_total' end,
      'state', case when p->>'state' ~ '^[A-Za-z]{1,20}$' then p->'state' end
    )) end;
$$;

create or replace function public._store_space_meta() returns trigger
language plpgsql set search_path = '' as $$
begin return new; end $$;

-- ingest: merge meta into x_meta (append to the existing function body via wrapper)
create or replace function public.ingest_meta_merge(p_space uuid, p_meta jsonb) returns void
language sql security definer set search_path = '' as $$
  update public.spaces set x_meta = x_meta || public._clean_meta(p_meta) where id = p_space and p_meta is not null;
$$;
revoke execute on function public.ingest_meta_merge(uuid, jsonb) from public, anon, authenticated;
drop function public._store_space_meta();
