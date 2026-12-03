-- Tapped In: let a host delete their OWN Spaces (used by "Remove empty Spaces" on Your Spaces).
-- ADDITIVE and idempotent. Only adds one delete policy if none exists; changes no data, table or existing policy.
-- Safe to run more than once. Run it only if the dashboard says deleting Spaces isn't allowed yet.

do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'spaces' and column_name = 'host_id')
     and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'spaces' and cmd in ('DELETE', 'ALL')) then
    create policy spaces_delete_own on public.spaces for delete to authenticated using (host_id = auth.uid());
  end if;
end $$;

grant delete on public.spaces to authenticated;
