-- Tapped In: new Spaces start private. The host turns sharing on from the Space page.
-- ADDITIVE and idempotent: only changes the column default. It does not update, alter
-- or delete any existing row, table, function or policy. Safe to run more than once.
-- Existing Spaces keep whatever share_public they already have.

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'spaces' and column_name = 'share_public'
  ) then
    alter table public.spaces alter column share_public set default false;
  end if;
end $$;
