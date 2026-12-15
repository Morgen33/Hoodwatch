-- Recorded from the applied Supabase migration 20260928144128 (hoodwatch_core_schema).
-- The original SQL is reproduced as applied to project gyspxodpxmpzxwskrbia.
-- Hosts (one per signed-in X account)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  x_handle text,
  x_user_id text,
  display_name text,
  avatar_url text,
  ingest_token_hash text unique,          -- sha256 of the extension's token
  plan text not null default 'free',
  created_at timestamptz not null default now()
);

-- One row per Space a host tracked
create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  space_id text not null,                 -- X's Space id (x.com/i/spaces/<id>)
  title text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  peak_listeners int not null default 0,
  total_reactions int not null default 0,
  unique (host_id, space_id)
);

create table public.reactions (
  id bigint generated always as identity primary key,
  space_uuid uuid not null references public.spaces(id) on delete cascade,
  host_id uuid not null references public.profiles(id) on delete cascade,
  x_username text,
  x_display_name text,
  x_user_id text,
  emoji text not null,
  reacted_at timestamptz not null default now()
);
create index reactions_space_idx on public.reactions (space_uuid, reacted_at);
create index reactions_host_user_idx on public.reactions (host_id, x_username);

create table public.occupancy_samples (
  id bigint generated always as identity primary key,
  space_uuid uuid not null references public.spaces(id) on delete cascade,
  host_id uuid not null references public.profiles(id) on delete cascade,
  listeners int not null,
  total_participants int,
  sampled_at timestamptz not null default now()
);
create index occupancy_space_idx on public.occupancy_samples (space_uuid, sampled_at);

create table public.giveaways (
  id uuid primary key default gen_random_uuid(),
  space_uuid uuid not null references public.spaces(id) on delete cascade,
  host_id uuid not null references public.profiles(id) on delete cascade,
  emoji_filter text,
  min_reactions int not null default 1,
  entrants jsonb not null default '[]',   -- snapshot of eligible handles at draw time
  winner_username text,
  seed text,                              -- published so draws are verifiable
  drawn_at timestamptz not null default now()
);
create index giveaways_space_idx on public.giveaways (space_uuid);

-- Wallet claim / allowlist campaigns
create table public.claim_campaigns (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  slug text not null unique,
  title text not null,
  space_uuid uuid references public.spaces(id) on delete set null,
  min_reactions int not null default 1,
  chain text not null default 'any' check (chain in ('solana','ethereum','any')),
  is_open boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.claims (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.claim_campaigns(id) on delete cascade,
  x_username text not null,
  x_user_id text not null,
  wallet text not null,
  chain text not null check (chain in ('solana','ethereum')),
  created_at timestamptz not null default now(),
  unique (campaign_id, x_user_id)
);
create index claims_campaign_idx on public.claims (campaign_id);

-- Regulars across all of a host's Spaces
create view public.regulars with (security_invoker = true) as
select
  r.host_id,
  r.x_username,
  max(r.x_display_name) as x_display_name,
  max(r.x_user_id) as x_user_id,
  count(distinct r.space_uuid) as spaces_attended,
  count(*) as total_reactions,
  min(r.reacted_at) as first_seen,
  max(r.reacted_at) as last_seen
from public.reactions r
where r.x_username is not null
group by r.host_id, r.x_username;

-- RLS: hosts only ever see their own data
alter table public.profiles enable row level security;
alter table public.spaces enable row level security;
alter table public.reactions enable row level security;
alter table public.occupancy_samples enable row level security;
alter table public.giveaways enable row level security;
alter table public.claim_campaigns enable row level security;
alter table public.claims enable row level security;

create policy "own profile read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "own spaces" on public.spaces for all to authenticated using (host_id = (select auth.uid())) with check (host_id = (select auth.uid()));
create policy "own reactions read" on public.reactions for select to authenticated using (host_id = (select auth.uid()));
create policy "own occupancy read" on public.occupancy_samples for select to authenticated using (host_id = (select auth.uid()));
create policy "own giveaways" on public.giveaways for all to authenticated using (host_id = (select auth.uid())) with check (host_id = (select auth.uid()));
create policy "own campaigns" on public.claim_campaigns for all to authenticated using (host_id = (select auth.uid())) with check (host_id = (select auth.uid()));
create policy "open campaigns public read" on public.claim_campaigns for select to anon, authenticated using (is_open);
create policy "host reads own claims" on public.claims for select to authenticated
  using (exists (select 1 from public.claim_campaigns c where c.id = campaign_id and c.host_id = (select auth.uid())));
-- reactions/occupancy/claims inserts happen server-side (service role) after token / X-login checks

-- Auto-create profile on sign-up (X OAuth metadata)
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, x_handle, x_user_id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'user_name', new.raw_user_meta_data->>'preferred_username'),
    coalesce(new.raw_user_meta_data->>'provider_id', new.raw_user_meta_data->>'sub'),
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'avatar_url'
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep space counters fresh
create function public.bump_space_reactions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.spaces set total_reactions = total_reactions + 1 where id = new.space_uuid;
  return new;
end $$;
create trigger reactions_bump after insert on public.reactions
  for each row execute function public.bump_space_reactions();

create function public.bump_space_peak() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.spaces set peak_listeners = greatest(peak_listeners, new.listeners) where id = new.space_uuid;
  return new;
end $$;
create trigger occupancy_bump after insert on public.occupancy_samples
  for each row execute function public.bump_space_peak();

revoke execute on function public.handle_new_user() from anon, authenticated, public;
revoke execute on function public.bump_space_reactions() from anon, authenticated, public;
revoke execute on function public.bump_space_peak() from anon, authenticated, public;
