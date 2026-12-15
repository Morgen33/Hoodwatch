-- Recorded from the applied Supabase migration 20260928152526 (drop_public_campaign_read).
-- The original SQL is reproduced as applied to project gyspxodpxmpzxwskrbia.
-- The public claim page goes through claim_status(); no need to expose campaign rows directly.
drop policy if exists "open campaigns public read" on public.claim_campaigns;
