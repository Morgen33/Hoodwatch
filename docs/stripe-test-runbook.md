# Stripe test-mode runbook (manual card run)

Run this against **test mode only** (`sk_test_…`, Stripe dashboard toggled to "Test mode"). Never use a live key for any step here.
Check the `subscriptions` row in Supabase after every step:

```sql
select status, trial_end, current_period_end, cancel_at_period_end, past_due_since, stripe_subscription_id, updated_at
from public.subscriptions where user_id = (select id from public.profiles where lower(x_handle) = lower('HANDLE'));
```

Price: the plan is **$10/month** (test-mode price with lookup key `tappedin_monthly`; `node scripts/stripe-setup-new-account.mjs` creates it, the coupons, promo codes, portal configuration and webhook in a fresh test account). The test account is the new "Tapped In" account, not the retired one (acct_1UfBzWK06SNf3gas).

Setup: a Preview or local deploy with `STRIPE_SECRET_KEY` (test), `STRIPE_WEBHOOK_SECRET` (from `stripe listen --forward-to localhost:3000/api/stripe/webhook` or a test-mode webhook endpoint), a test-mode price with lookup key `tappedin_monthly`, and the Supabase service key. Use a throwaway X account. Tag test customers (`metadata.user_id` is set by the app) so you can find and delete them at the end.

| # | Step | Expected `subscriptions` row | Expected in the app |
|---|---|---|---|
| 1 | Sign in with the throwaway account, open Plan & billing, start the free trial (no card). | `status=trialing`, `trial_end` = now + 14 days | "Trial · 14d left"; leaderboard, giveaway, exports unlocked |
| 2 | Plan check from the extension (`/api/extension/plan` with the key). | unchanged | `plan` is the paid plan |
| 3 | During the trial click **Subscribe now**; pay with `4242 4242 4242 4242`, any future date/CVC. | `status=active`, `trial_end` null or past, `current_period_end` ≈ +1 month | "Tapped In"; one $10 charge on the customer |
| 4 | Repeat 1 and 3 with a declined card `4000 0000 0000 0341` (attaches, then fails on charge). | `status=past_due` (or `incomplete`), `past_due_since` set | Plan still on for 3 days from `past_due_since`, then Free |
| 5 | Manage billing → Cancel. | `cancel_at_period_end=true`, status still `active` | Plan stays until `current_period_end` + 1 day at most, then Free |
| 6 | Trial expiry: attach the customer to a **test clock** and advance past `trial_end` with no card. | after the clock passes: `status=canceled` or `trial_end` in the past | Free; no charge; data still there |
| 7 | Advance the clock past `current_period_end` for a cancelled sub. | `status=canceled` | Free |
| 8 | Run the cron by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://<preview>/api/cron/billing`. | rows match Stripe | JSON summary with no errors |
| 9 | Promo code: create a promotion code with `metadata.x_handle=<handle>` and `max_redemptions=1`; redeem as that handle, then as another handle. | first works; second is refused | message from `CODE_MESSAGES` |
| 10 | Duplicate sub: create a second subscription for the same customer in the Stripe dashboard. | one stays, the extra is cancelled | no double billing |

Clean-up (test mode): delete the test clock (this deletes its customers), delete any other test customers you made, remove test-mode webhook endpoints you added, and delete the throwaway profile row if you want a clean DB.

Failure checklist: webhook signature errors mean `STRIPE_WEBHOOK_SECRET` doesn't match the endpoint; a row that never updates means the webhook isn't reaching `/api/stripe/webhook` (check Vercel logs and `public.error_notes` if present).
