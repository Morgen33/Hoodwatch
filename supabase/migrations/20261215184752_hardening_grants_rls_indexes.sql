-- Recorded from the applied Supabase migration 20261215184752 (hardening_grants_rls_indexes).
-- The original SQL is reproduced as applied to project gyspxodpxmpzxwskrbia.

-- Hardening (Dec 15 2026): least-privilege table grants, RLS init-plan fixes, FK indexes. cmh_* objects are not touched.
do $$
declare r record;
begin
  for r in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','v','m','p') and c.relname not like 'cmh\_%' loop
    execute format('revoke all on public.%I from anon', r.relname);
    execute format('revoke truncate, references, trigger on public.%I from authenticated', r.relname);
  end loop;
end $$;
-- Writes to these only ever happen through security-definer functions (ingest_events, submit_claim, draw_giveaway) or the server.
revoke insert, update, delete on public.reactions, public.occupancy_samples, public.claims, public.giveaways from authenticated;
revoke insert on public.spaces from authenticated;
revoke insert, update on public.space_participants from authenticated;
revoke insert, update, delete on public.regulars from authenticated;

-- RLS: evaluate auth.uid() once per query, not once per row.
drop policy if exists sponsor_tags_delete_own on public.sponsor_tags;
drop policy if exists sponsor_tags_insert_own on public.sponsor_tags;
drop policy if exists sponsor_tags_select_own on public.sponsor_tags;
drop policy if exists sponsor_tags_update_own on public.sponsor_tags;
create policy sponsor_tags_select_own on public.sponsor_tags for select to authenticated using (host_id = (select auth.uid()));
create policy sponsor_tags_insert_own on public.sponsor_tags for insert to authenticated with check (host_id = (select auth.uid()));
create policy sponsor_tags_update_own on public.sponsor_tags for update to authenticated using (host_id = (select auth.uid())) with check (host_id = (select auth.uid()));
create policy sponsor_tags_delete_own on public.sponsor_tags for delete to authenticated using (host_id = (select auth.uid()));
drop policy if exists subscriptions_select_own on public.subscriptions;
create policy subscriptions_select_own on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists space_participants_select_own on public.space_participants;
drop policy if exists space_participants_delete_own on public.space_participants;
create policy space_participants_select_own on public.space_participants for select to authenticated using (host_id = (select auth.uid()));
create policy space_participants_delete_own on public.space_participants for delete to authenticated using (host_id = (select auth.uid()));
drop policy if exists her_era_wallets_select_own on public.her_era_wallets;
create policy her_era_wallets_select_own on public.her_era_wallets for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists her_era_claims_select_own on public.her_era_claims;
create policy her_era_claims_select_own on public.her_era_claims for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists her_era_access_select_own on public.her_era_access;
create policy her_era_access_select_own on public.her_era_access for select to authenticated using (user_id = (select auth.uid()));

create index if not exists claim_campaigns_host_id_idx on public.claim_campaigns (host_id);
create index if not exists claim_campaigns_space_uuid_idx on public.claim_campaigns (space_uuid);
create index if not exists giveaways_host_id_idx on public.giveaways (host_id);
create index if not exists occupancy_samples_host_id_idx on public.occupancy_samples (host_id);

