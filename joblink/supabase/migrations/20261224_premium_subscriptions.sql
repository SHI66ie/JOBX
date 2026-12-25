-- ============================================================
-- JOMP - Premium plan subscriptions for candidates (Paystack)
-- Migration: 20261224_premium_subscriptions.sql
-- Safe and idempotent to run in the Supabase SQL Editor.
-- ============================================================

-- One row per user: the current Premium state. The server reads and writes
-- this table with the service role key only, so no browser can grant itself
-- Premium or change its billing dates.
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'premium',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired')),
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
  paystack_customer_code TEXT,
  paystack_subscription_code TEXT,
  paystack_email_token TEXT,
  current_period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_paystack_subscription_code_key
  ON public.subscriptions (paystack_subscription_code)
  WHERE paystack_subscription_code IS NOT NULL;

-- One row per Paystack charge we have already applied. The browser callback
-- and the webhook can both arrive for the same payment; this key stops the
-- user from getting two billing periods for one charge.
CREATE TABLE IF NOT EXISTS public.paystack_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  amount_kobo INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paystack_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.subscriptions FROM anon, authenticated;
REVOKE ALL ON public.paystack_events FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON public.subscriptions TO service_role;
GRANT SELECT, INSERT, DELETE ON public.paystack_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.paystack_events_id_seq TO service_role;

NOTIFY pgrst, 'reload schema';
