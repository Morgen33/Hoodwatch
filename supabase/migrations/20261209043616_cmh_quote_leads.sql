-- Recorded from the applied Supabase migration 20261209043616 (cmh_quote_leads).
-- The original SQL is reproduced as applied to project gyspxodpxmpzxwskrbia.
-- NOTE: cmh_ objects belong to the separate CMH Marketing quote-lead form that shares this Supabase project.
-- Tapped In does not use them. Recorded here only so the migration history matches the database.
create table public.cmh_quote_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254),
  phone text check (phone is null or char_length(phone) <= 40),
  business text check (business is null or char_length(business) <= 160),
  message text not null check (char_length(message) between 1 and 4000),
  source_page text check (source_page is null or char_length(source_page) <= 300),
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  status text not null default 'new' check (status in ('new','contacted','won','lost','spam'))
);
comment on table public.cmh_quote_leads is 'Quote requests from the builtbycmh.com form (CMH Marketing). RLS on, no policies: only service_role (dashboard / server) can read or write. Inserts from the site go through submit_cmh_quote_lead().';
create index cmh_quote_leads_created_at_idx on public.cmh_quote_leads (created_at desc);
alter table public.cmh_quote_leads enable row level security;
revoke all on table public.cmh_quote_leads from public, anon, authenticated;

create or replace function public.submit_cmh_quote_lead(
  p_name text, p_email text, p_phone text, p_business text,
  p_message text, p_source_page text, p_user_agent text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if (select count(*) from public.cmh_quote_leads where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.cmh_quote_leads (name, email, phone, business, message, source_page, user_agent)
  values (
    left(btrim(p_name), 120), left(btrim(p_email), 254),
    nullif(left(btrim(coalesce(p_phone, '')), 40), ''),
    nullif(left(btrim(coalesce(p_business, '')), 160), ''),
    left(btrim(p_message), 4000),
    nullif(left(coalesce(p_source_page, ''), 300), ''),
    nullif(left(coalesce(p_user_agent, ''), 300), '')
  ) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.submit_cmh_quote_lead(text,text,text,text,text,text,text) from public, authenticated;
grant execute on function public.submit_cmh_quote_lead(text,text,text,text,text,text,text) to anon;
