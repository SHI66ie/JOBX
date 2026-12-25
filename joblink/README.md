# JOMP app (`joblink`)

Next.js app for [jomponline.com](https://jomponline.com).

## Local

```bash
cp .env.example .env.local
npm install
npm run dev
```

## Deploy

Production is **Netlify only**. Deploy from the repository root. The root `netlify.toml` sets `base = "joblink"` and uses `@netlify/plugin-nextjs`.

Set `NEXT_PUBLIC_SITE_URL=https://jomponline.com` in the Netlify environment. Do not point this app at a Vercel or `*.netlify.app` hostname.

## Database updates

Waitlist signups from `/waitlist` are stored in `public.waitlist_signups`. Before they can be saved,
run these migrations in the connected project's Supabase SQL Editor, in order:

1. [`supabase/migrations/20261207_waitlist_signups.sql`](supabase/migrations/20261207_waitlist_signups.sql)
2. [`supabase/migrations/20261216_waitlist_ip_limit.sql`](supabase/migrations/20261216_waitlist_ip_limit.sql)
3. [`supabase/migrations/20261216_waitlist_server_only.sql`](supabase/migrations/20261216_waitlist_server_only.sql)
4. [`supabase/migrations/20261219_waitlist_device_limit.sql`](supabase/migrations/20261219_waitlist_device_limit.sql)

The form shows an inline error until the table exists. Waitlist inserts are server-only: set
`SUPABASE_SERVICE_ROLE_KEY` in Netlify (never expose it as `NEXT_PUBLIC_*`). Anonymous and
authenticated roles have no access to the table, so a direct Supabase request with the anon key
cannot bypass the one-spot-per-device limit.

The `/waitlist` server action gives each browser a long-lived httpOnly cookie
(`jomp_waitlist_device`) on the first signup and stores only its SHA-256 hash in `device_hash`.
The unique index on `device_hash` enforces one spot per device. The old per-IP unique index is
dropped, so people on the same network can each join. Clearing site data gives a device a new
cookie, so the limit is a speed bump, not a hard identity check.

## Premium plan (Paystack)

Candidates can pay NGN 2,500 per month for JOMP Premium. Premium removes the daily AI cap
(free accounts get 10 successful AI actions per day) and removes the JOMP watermark from CV PDFs.
Employer and admin accounts are not capped and do not need Premium.

Run [`supabase/migrations/20261224_premium_subscriptions.sql`](supabase/migrations/20261224_premium_subscriptions.sql)
in the Supabase SQL Editor. It creates `subscriptions` and `paystack_events`, both locked to the
service role.

Setup in Paystack:

1. Create a plan in the Paystack dashboard: NGN 2,500, monthly interval. Copy its plan code (`PLN_...`).
2. Add the webhook URL `https://jomponline.com/api/paystack/webhook` in Paystack (Settings → API Keys & Webhooks).
3. Set these server-only variables in Netlify (never `NEXT_PUBLIC_*`):
   - `PAYSTACK_SECRET_KEY` (`sk_live_...` or `sk_test_...`)
   - `PAYSTACK_PREMIUM_PLAN_CODE` (`PLN_...`)

Checkout starts from `/dashboard/premium`. Paystack returns the browser to
`/api/paystack/callback`, which verifies the payment before Premium turns on. Renewals and
cancellations arrive by webhook. `paystack_events` stops a callback and webhook for the same
charge from granting two billing periods. The Premium page and settings show the status; no
Supabase session can write the `subscriptions` table directly.

## Admin console

The admin console has its own URL and sign in:

- Sign in: `/admin/login` (only an account with `users.role = 'admin'` can enter).
- Overview: `/admin`
- Activity feed: `/admin/activity`
- Waitlist emails and CSV export: `/admin/waitlist`
- AI performance: `/admin/ai`
- Users, jobs, and companies: `/admin/users`, `/admin/jobs`, `/admin/companies`

The public homepage stats use one SQL function. Run
[`supabase/migrations/20261220_landing_stats.sql`](supabase/migrations/20261220_landing_stats.sql)
in the Supabase SQL Editor. Until it is applied, the homepage hides the stats section.

Run [`supabase/migrations/20261217_admin_analytics.sql`](supabase/migrations/20261217_admin_analytics.sql)
in the Supabase SQL Editor after the waitlist migrations. It creates `activity_events` and
`ai_usage_logs`, locks both tables to the service role, and backfills history from existing users,
companies, jobs, applications, and waitlist signups. The admin pages and action logging need
`SUPABASE_SERVICE_ROLE_KEY` in the server environment. AI performance and activity reports are
empty until the migration is applied; new events record from that point on.

If posting returns `PGRST204` for `jobs.company_id`, run
[`supabase/migrations/20260929_job_posting_columns.sql`](supabase/migrations/20260929_job_posting_columns.sql)
in the connected project's Supabase SQL Editor, then retry posting. This adds the
missing job columns, links older jobs to their employer's company when unambiguous,
and reloads the API schema cache. It preserves existing jobs and access policies.
The verification query should return all six columns.

If posting returns `23514` for `jobs_status_check` or `jobs_job_type_check`, run
[`supabase/migrations/20260930_job_posting_constraints.sql`](supabase/migrations/20260930_job_posting_constraints.sql).
This allows the form's published status and temporary job type while preserving legacy active jobs.
