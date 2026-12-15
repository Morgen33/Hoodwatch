-- Recorded from the applied Supabase migration 20260930085024 (spaces_last_activity_col).
-- The original SQL is reproduced as applied to project gyspxodpxmpzxwskrbia.
alter table public.spaces add column last_activity_at timestamptz;
update public.spaces s set last_activity_at = greatest(s.started_at,
  (select max(reacted_at) from public.reactions r where r.space_uuid = s.id),
  (select max(sampled_at) from public.occupancy_samples o where o.space_uuid = s.id));
alter table public.spaces alter column last_activity_at set default now();

create or replace function public.bump_space_reactions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.spaces set total_reactions = total_reactions + 1,
         last_activity_at = greatest(coalesce(last_activity_at, new.reacted_at), new.reacted_at)
   where id = new.space_uuid;
  return new;
end $$;

create or replace function public.bump_space_peak() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.spaces set peak_listeners = greatest(peak_listeners, new.listeners),
         last_activity_at = greatest(coalesce(last_activity_at, new.sampled_at), new.sampled_at)
   where id = new.space_uuid;
  return new;
end $$;
revoke execute on function public.bump_space_reactions() from anon, authenticated, public;
revoke execute on function public.bump_space_peak() from anon, authenticated, public;
