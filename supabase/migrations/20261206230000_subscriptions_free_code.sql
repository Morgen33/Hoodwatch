-- True when the subscription is on a 100%-off-forever code, so the billing page can say "nothing to pay" instead of "renews".
alter table public.subscriptions add column if not exists free_code boolean not null default false;
