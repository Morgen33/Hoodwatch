-- When the host's extension last asked for its plan (written by /api/extension/plan with the service key).
-- Shown on the billing page so a host can tell whether their extension is connected.
alter table public.profiles add column if not exists extension_seen_at timestamptz;
