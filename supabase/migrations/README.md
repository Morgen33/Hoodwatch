# Migrations: repo versus applied

The Supabase project (`gyspxodpxmpzxwskrbia`) is shared with the CMH Marketing quote-lead form, and migrations were applied
through the Supabase tool, which stamps its own version (a timestamp of when it ran). Some files in this folder were written
first with a different version number. The SQL is the same; only the version prefix differs.

The database's own record is `supabase_migrations.schema_migrations`. **Do not renumber or re-apply files here to "fix" the
mismatch.** New migrations: apply with the Supabase tool or `supabase db push`, then commit the file with the version it was applied as.

| Repo file | Applied version | Applied name |
|---|---|---|
| 20260928144128_hoodwatch_core_schema.sql | 20260928144128 | hoodwatch_core_schema |
| 20260928144706_hoodwatch_rpcs.sql | 20260928144706 | hoodwatch_rpcs |
| 20260928152051_space_summary_rpc.sql | 20260928152051 | space_summary_rpc |
| 20260928152101_space_summary_cleanup.sql | 20260928152101 | space_summary_cleanup |
| 20260928152526_drop_public_campaign_read.sql | 20260928152526 | drop_public_campaign_read |
| 20260929025616_ingest_backfill_names.sql | 20260929025616 | ingest_backfill_names |
| 20260930084951_public_space_share.sql | 20260930084951 | public_space_share |
| 20260930085015_public_space_last_activity.sql | 20260930085015 | public_space_last_activity |
| 20260930085024_spaces_last_activity_col.sql | 20260930085024 | spaces_last_activity_col |
| 20260930092531_space_host_and_title_from_x.sql | 20260930092531 | space_host_and_title_from_x |
| 20260930092627_space_meta_and_analytics.sql | 20260930092627 | space_meta_and_analytics |
| 20260930092644_ingest_calls_meta_merge.sql | 20260930092644 | ingest_calls_meta_merge |
| 20261202230000_sponsor_tags_and_public_timeline.sql | 20261203131631 | sponsor_tags_and_public_timeline |
| 20261203100000_spaces_owner_delete.sql | 20261203131636 | spaces_owner_delete |
| 20261203130000_billing_subscriptions.sql | 20261203131640 | billing_subscriptions |
| 20261203140000_space_participants.sql | 20261203131645 | space_participants |
| 20261203150000_spaces_share_private_default.sql | 20261203132123 | spaces_share_private_default |
| 20261203160000_her_era_holders.sql | 20261203163052 | her_era_holders |
| 20261203180000_allowlist_all_chains.sql | 20261203215538 | allowlist_all_chains |
| 20261203200000_allowlist_robinhood_chain.sql | 20261203223921 | allowlist_robinhood_chain |
| 20261206220000_extension_seen_at.sql | 20261206221736 | extension_seen_at |
| 20261206230000_subscriptions_free_code.sql | 20261206222256 | subscriptions_free_code |
| 20261206233000_security_hardening.sql | 20261206224645 | security_hardening |
| 20261209043616_cmh_quote_leads.sql | 20261209043616 | cmh_quote_leads (CMH form, not Tapped In) |
| 20261213040000_ingest_events_keep_ended.sql | 20261213040031 | ingest_events_keep_ended |
| 20261215101500_ingest_activity_heartbeat.sql | 20261215151158 | ingest_activity_heartbeat |
| 20261215151214_ingest_norm_heart_variants.sql | 20261215151214 | ingest_norm_heart_variants |
| 20261215130000_live_window_10_minutes.sql | 20261215180016 | live_window_10_minutes |
| 20261215184700_account_disable_and_plan_fn.sql | 20261215184700 | account_disable_and_plan_fn |
| 20261215184724_reliability_ingest_batches_and_error_tables.sql | 20261215184724 | reliability_ingest_batches_and_error_tables |
| 20261215184752_hardening_grants_rls_indexes.sql | 20261215184752 | hardening_grants_rls_indexes |

The `cmh_` objects belong to a different product. The file is kept only so the history matches; never edit or drop them from here.
