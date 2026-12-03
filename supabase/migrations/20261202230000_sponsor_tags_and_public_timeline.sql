-- Tapped In: sponsor tags + public per-minute timeline.
-- ADDITIVE ONLY. Creates one new table and one new function if they don't exist.
-- It never alters, replaces, or deletes any existing table, function, policy, or row.
-- Safe to run more than once.

-- 1) Sponsor tags: one row per (host, brand, emoji). Only the owner can see or change their tags.
create table if not exists public.sponsor_tags (
  id          uuid primary key default gen_random_uuid(),
  host_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  brand       text not null check (char_length(brand) between 1 and 80),
  emoji       text not null check (char_length(emoji) between 1 and 32),
  spaces      text not null default '' check (char_length(spaces) <= 4000), -- "all" or comma-separated space ids
  created_at  timestamptz not null default now(),
  unique (host_id, brand, emoji)
);

create index if not exists sponsor_tags_host_created_idx on public.sponsor_tags (host_id, created_at desc);

alter table public.sponsor_tags enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sponsor_tags' and policyname = 'sponsor_tags_select_own') then
    create policy sponsor_tags_select_own on public.sponsor_tags for select to authenticated using (host_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sponsor_tags' and policyname = 'sponsor_tags_insert_own') then
    create policy sponsor_tags_insert_own on public.sponsor_tags for insert to authenticated with check (host_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sponsor_tags' and policyname = 'sponsor_tags_update_own') then
    create policy sponsor_tags_update_own on public.sponsor_tags for update to authenticated using (host_id = auth.uid()) with check (host_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sponsor_tags' and policyname = 'sponsor_tags_delete_own') then
    create policy sponsor_tags_delete_own on public.sponsor_tags for delete to authenticated using (host_id = auth.uid());
  end if;
end $$;

revoke all on public.sponsor_tags from anon;
grant select, insert, update, delete on public.sponsor_tags to authenticated;

-- 2) Public timeline for /s/<slug>: reactions per minute for a Space the host made public.
--    Returns only (minute, count). No handles, ids, emoji, or anything about private Spaces.
do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'public_space_timeline'
  ) then
    execute $fn$
      create function public.public_space_timeline(p_slug text)
      returns table (t timestamptz, n integer)
      language sql
      stable
      security definer
      set search_path = public
      as $body$
        select date_trunc('minute', r.reacted_at) as t, count(*)::int as n
        from public.spaces s
        join public.reactions r on r.space_uuid = s.id
        where s.share_slug = p_slug
          and s.share_public is true
        group by 1
        order by 1
        limit 2880
      $body$
    $fn$;
    revoke all on function public.public_space_timeline(text) from public;
    grant execute on function public.public_space_timeline(text) to anon, authenticated;
  end if;
end $$;
