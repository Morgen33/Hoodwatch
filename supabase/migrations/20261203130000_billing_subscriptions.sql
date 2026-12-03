-- Tapped In: billing (Stripe subscriptions) for the paywall.
-- ADDITIVE ONLY and idempotent. Creates one table and two read-only functions if they don't exist.
-- It never alters, replaces, or deletes any existing table, function, policy, or row. Safe to run more than once.
--
-- Who writes here: only the Stripe webhook / checkout return on the server, using the service_role key
-- (service_role bypasses RLS). Signed-in hosts can READ their own row and nothing else. Anonymous users get nothing
-- except the two small functions at the bottom (founding spots taken, and whether a public Space's host is on Pro).

create table if not exists public.subscriptions (
  user_id                 uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id      text unique,
  stripe_subscription_id  text unique,
  plan                    text not null default 'host' check (plan in ('host', 'pro')),
  status                  text not null default 'incomplete', -- Stripe status: trialing, active, past_due, canceled, unpaid, incomplete, ...
  price_id                text,
  founding                boolean not null default false,       -- has the founding-member discount ($5/mo for life)
  comped                  boolean not null default false,       -- set by hand for free accounts (you, friends); counts as Pro
  trial_end               timestamptz,
  current_period_end      timestamptz,
  cancel_at_period_end    boolean not null default false,
  livemode                boolean not null default false,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index if not exists subscriptions_customer_idx on public.subscriptions (stripe_customer_id);

alter table public.subscriptions enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'subscriptions' and policyname = 'subscriptions_select_own') then
    create policy subscriptions_select_own on public.subscriptions for select to authenticated using (user_id = auth.uid());
  end if;
end $$;

-- No insert/update/delete policies on purpose: only the server (service_role) changes billing rows.
revoke all on public.subscriptions from anon;
revoke insert, update, delete on public.subscriptions from authenticated;
grant select on public.subscriptions to authenticated;

-- Founding spots taken (live subscriptions that carry the founding discount). Returns one number, nothing else.
do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'tappedin_founding_taken'
  ) then
    execute $fn$
      create function public.tappedin_founding_taken()
      returns integer
      language sql
      stable
      security definer
      set search_path = public
      as $body$
        select count(*)::int from public.subscriptions
        where founding is true and status in ('trialing', 'active', 'past_due')
      $body$
    $fn$;
    revoke all on function public.tappedin_founding_taken() from public;
    grant execute on function public.tappedin_founding_taken() to anon, authenticated;
  end if;
end $$;

-- Plan of the host who owns a PUBLIC Space ('pro', 'host' or 'free'). Used to gate the embeddable leaderboard.
-- Reveals nothing for private Spaces (returns null).
do $$
begin
  -- Only installed if spaces has a host_id owner column; otherwise skipped and the embed simply stays ungated.
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'spaces' and column_name = 'host_id')
     and not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'tappedin_public_space_plan'
  ) then
    execute $fn$
      create function public.tappedin_public_space_plan(p_slug text)
      returns text
      language sql
      stable
      security definer
      set search_path = public
      as $body$
        select case
          when sub.comped then 'pro'
          when sub.status in ('trialing', 'active', 'past_due') then sub.plan
          else 'free'
        end
        from public.spaces s
        left join public.subscriptions sub on sub.user_id = s.host_id
        where s.share_slug = p_slug and s.share_public is true
        limit 1
      $body$
    $fn$;
    revoke all on function public.tappedin_public_space_plan(text) from public;
    grant execute on function public.tappedin_public_space_plan(text) to anon, authenticated;
  end if;
end $$;

-- Optional: give an account Pro for free (run separately, with the right handle):
-- insert into public.subscriptions (user_id, plan, status, comped)
-- select id, 'pro', 'active', true from public.profiles where lower(x_handle) = lower('YOUR_HANDLE')
-- on conflict (user_id) do update set comped = true, updated_at = now();
