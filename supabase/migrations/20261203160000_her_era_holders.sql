-- Tapped In: HER ERA holder perks (mint-to-unlock access and the holder price).
-- ADDITIVE ONLY and idempotent. Creates three tables and one read-only function if they don't exist.
-- It never alters, replaces, or deletes any existing table, function, policy, or row. Safe to run more than once.
--
-- Who writes here: only the server, with the service_role key (it bypasses RLS). Signed-in hosts can READ their own
-- rows. Nobody else can read anything, except the small embed function at the bottom.

-- Wallets a host has proven they control (by signing a message). One wallet belongs to one Tapped In account.
create table if not exists public.her_era_wallets (
  address          text primary key check (address = lower(address) and address ~ '^0x[0-9a-f]{40}$'),
  user_id          uuid not null references auth.users (id) on delete cascade,
  held             integer not null default 0,   -- HER ERA in this wallet at the last check
  verified_at      timestamptz not null default now(),
  last_checked_at  timestamptz not null default now()
);
create index if not exists her_era_wallets_user_idx on public.her_era_wallets (user_id);

-- Each HER ERA token can unlock mint access once, for one account, ever.
create table if not exists public.her_era_claims (
  token_id    integer primary key check (token_id between 1 and 2626),
  user_id     uuid not null references auth.users (id) on delete cascade,
  address     text not null,
  mint_tx     text not null,
  plan        text not null check (plan in ('host', 'pro')),
  claimed_at  timestamptz not null default now()
);
create index if not exists her_era_claims_user_idx on public.her_era_claims (user_id);

-- What HER ERA currently gives a host: free access until a date, and whether they're a holder (holder price).
create table if not exists public.her_era_access (
  user_id           uuid primary key references auth.users (id) on delete cascade,
  access_plan       text check (access_plan in ('host', 'pro')),
  access_until      timestamptz,
  holder            boolean not null default false,
  holder_checked_at timestamptz,
  updated_at        timestamptz not null default now()
);

alter table public.her_era_wallets enable row level security;
alter table public.her_era_claims enable row level security;
alter table public.her_era_access enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'her_era_wallets' and policyname = 'her_era_wallets_select_own') then
    create policy her_era_wallets_select_own on public.her_era_wallets for select to authenticated using (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'her_era_claims' and policyname = 'her_era_claims_select_own') then
    create policy her_era_claims_select_own on public.her_era_claims for select to authenticated using (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'her_era_access' and policyname = 'her_era_access_select_own') then
    create policy her_era_access_select_own on public.her_era_access for select to authenticated using (user_id = auth.uid());
  end if;
end $$;

revoke all on public.her_era_wallets, public.her_era_claims, public.her_era_access from anon;
revoke insert, update, delete on public.her_era_wallets, public.her_era_claims, public.her_era_access from authenticated;
grant select on public.her_era_wallets, public.her_era_claims, public.her_era_access to authenticated;

-- Same as tappedin_public_space_plan, but also counts free access unlocked by minting HER ERA.
-- New name on purpose, so the original function is left untouched. The embed tries this one first.
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'spaces' and column_name = 'host_id')
     and exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'subscriptions')
     and not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'tappedin_public_space_plan_v2'
  ) then
    execute $fn$
      create function public.tappedin_public_space_plan_v2(p_slug text)
      returns text
      language sql
      stable
      security definer
      set search_path = public
      as $body$
        select case
          when sub.comped then 'pro'
          when sub.status in ('trialing', 'active', 'past_due') and sub.plan = 'pro' then 'pro'
          when acc.access_until > now() and acc.access_plan = 'pro' then 'pro'
          when sub.status in ('trialing', 'active', 'past_due') then sub.plan
          when acc.access_until > now() then acc.access_plan
          else 'free'
        end
        from public.spaces s
        left join public.subscriptions sub on sub.user_id = s.host_id
        left join public.her_era_access acc on acc.user_id = s.host_id
        where s.share_slug = p_slug and s.share_public is true
        limit 1
      $body$
    $fn$;
    revoke all on function public.tappedin_public_space_plan_v2(text) from public;
    grant execute on function public.tappedin_public_space_plan_v2(text) to anon, authenticated;
  end if;
end $$;
