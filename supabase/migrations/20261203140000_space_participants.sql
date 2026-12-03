-- Tapped In: who was in each Space (host, co-hosts, speakers, and the listeners X showed on the page).
-- ADDITIVE and idempotent: creates one table and one function if they don't exist. It never alters,
-- replaces or deletes any existing table, function, policy or row. Safe to run more than once.
--
-- The listener list comes from X's own Space info and is a sample (X caps it), not a full audience list.

-- 1) Table. Rows belong to the Space's owner; removing a Space removes its rows.
create table if not exists public.space_participants (
  id            uuid primary key default gen_random_uuid(),
  space_uuid    uuid not null references public.spaces (id) on delete cascade,
  host_id       uuid not null references auth.users (id) on delete cascade,
  participant_key text not null check (char_length(participant_key) between 1 and 80), -- x:<user id> | p:<periscope id> | h:<handle>
  x_user_id     text check (char_length(x_user_id) <= 32),
  periscope_id  text check (char_length(periscope_id) <= 64),
  handle        text check (char_length(handle) <= 15),
  display_name  text check (char_length(display_name) <= 100),
  avatar_url    text check (char_length(avatar_url) <= 500),
  role          text not null check (role in ('host', 'cohost', 'speaker', 'listener')),
  joined_at     timestamptz,
  first_seen    timestamptz not null default now(),
  last_seen     timestamptz not null default now(),
  unique (space_uuid, participant_key)
);

create index if not exists space_participants_host_idx on public.space_participants (host_id, space_uuid);
create index if not exists space_participants_handle_idx on public.space_participants (host_id, lower(handle));

alter table public.space_participants enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'space_participants' and policyname = 'space_participants_select_own') then
    create policy space_participants_select_own on public.space_participants for select to authenticated using (host_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'space_participants' and policyname = 'space_participants_delete_own') then
    create policy space_participants_delete_own on public.space_participants for delete to authenticated using (host_id = auth.uid());
  end if;
end $$;

revoke all on public.space_participants from anon;
grant select, delete on public.space_participants to authenticated;

-- 2) Ingest function for the extension, authorized by the same per-host key as ingest_events.
--    The key is matched against profiles.ingest_token_hash as a SHA-256 hash (bytea, hex or base64).
--    It only writes to a Space that already exists for that host (ingest_events creates it first).
do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'ingest_participants'
  ) then
    execute $fn$
      create function public.ingest_participants(p_token text, p_space_id text, p_participants jsonb)
      returns integer
      language plpgsql
      security definer
      set search_path = public
      as $body$
      declare
        v_type  text;
        v_host  uuid;
        v_space uuid;
        v_hash  bytea;
        v_n     integer := 0;
      begin
        if p_token is null or char_length(p_token) < 8 or char_length(p_token) > 200 then
          raise exception 'participants: token not recognized';
        end if;
        if p_space_id is null or p_space_id !~ '^[A-Za-z0-9]{1,40}$' then
          raise exception 'participants: bad space id';
        end if;
        if p_participants is null or jsonb_typeof(p_participants) <> 'array' then
          return 0;
        end if;

        v_hash := sha256(convert_to(p_token, 'UTF8'));
        select data_type into v_type from information_schema.columns
          where table_schema = 'public' and table_name = 'profiles' and column_name = 'ingest_token_hash';
        if v_type = 'bytea' then
          execute 'select id from public.profiles where ingest_token_hash = $1 limit 1' into v_host using v_hash;
        else
          execute 'select id from public.profiles where ingest_token_hash in ($1, $2, $3) limit 1'
            into v_host using encode(v_hash, 'hex'), encode(v_hash, 'base64'), '\x' || encode(v_hash, 'hex');
        end if;
        if v_host is null then
          raise exception 'participants: token not recognized';
        end if;

        select id into v_space from public.spaces where host_id = v_host and space_id = p_space_id limit 1;
        if v_space is null then
          return 0;
        end if;

        with incoming as (
          select
            left(e->>'key', 80) as k,
            nullif(left(e->>'id', 32), '') as xid,
            nullif(left(e->>'pid', 64), '') as pid,
            case when (e->>'handle') ~ '^[A-Za-z0-9_]{1,15}$' then e->>'handle' end as handle,
            nullif(left(e->>'name', 100), '') as nm,
            case when (e->>'avatar') ~ '^https://' then left(e->>'avatar', 500) end as avatar,
            case when e->>'role' in ('host', 'cohost', 'speaker', 'listener') then e->>'role' else 'listener' end as role,
            case when (e->>'joined') ~ '^[0-9]{10,14}$' then to_timestamp((e->>'joined')::bigint / 1000.0) end as joined
          from jsonb_array_elements(p_participants) with ordinality as t(e, i)
          where jsonb_typeof(e) = 'object' and coalesce(e->>'key', '') <> '' and t.i <= 2000
        ), dedup as (
          select k, max(xid) as xid, max(pid) as pid, max(handle) as handle, max(nm) as nm, max(avatar) as avatar,
                 (array_agg(role order by case role when 'host' then 4 when 'cohost' then 3 when 'speaker' then 2 else 1 end desc))[1] as role,
                 min(joined) as joined
          from incoming group by k
        )
        insert into public.space_participants as sp
          (space_uuid, host_id, participant_key, x_user_id, periscope_id, handle, display_name, avatar_url, role, joined_at)
        select v_space, v_host, k, xid, pid, handle, nm, avatar, role, joined from dedup
        on conflict (space_uuid, participant_key) do update set
          x_user_id    = coalesce(excluded.x_user_id, sp.x_user_id),
          periscope_id = coalesce(excluded.periscope_id, sp.periscope_id),
          handle       = coalesce(excluded.handle, sp.handle),
          display_name = coalesce(excluded.display_name, sp.display_name),
          avatar_url   = coalesce(excluded.avatar_url, sp.avatar_url),
          role = case when (case excluded.role when 'host' then 4 when 'cohost' then 3 when 'speaker' then 2 else 1 end)
                         > (case sp.role when 'host' then 4 when 'cohost' then 3 when 'speaker' then 2 else 1 end)
                      then excluded.role else sp.role end,
          joined_at = least(coalesce(sp.joined_at, excluded.joined_at), coalesce(excluded.joined_at, sp.joined_at)),
          last_seen = now();
        get diagnostics v_n = row_count;
        return v_n;
      end
      $body$
    $fn$;
    revoke all on function public.ingest_participants(text, text, jsonb) from public;
    grant execute on function public.ingest_participants(text, text, jsonb) to anon, authenticated;
  end if;
end $$;
