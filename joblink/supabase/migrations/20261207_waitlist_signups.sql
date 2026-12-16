-- ============================================================
-- JOMP - Waitlist signups
-- Migration: 20261207_waitlist_signups.sql
-- Safe and idempotent to run in the Supabase SQL Editor
-- ============================================================

CREATE TABLE IF NOT EXISTS public.waitlist_signups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'applicant' CHECK (role = 'applicant'),
  source TEXT NOT NULL DEFAULT 'waitlist',
  ip_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- One row per address, regardless of casing.
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_signups_email_key
  ON public.waitlist_signups (lower(email));

-- One row per hashed IP address.
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_signups_ip_hash_key
  ON public.waitlist_signups (ip_hash)
  WHERE ip_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_waitlist_signups_created_at
  ON public.waitlist_signups (created_at DESC);

ALTER TABLE public.waitlist_signups ENABLE ROW LEVEL SECURITY;

-- Inserts are server-only. The /waitlist server action uses the service role
-- key, which bypasses RLS, after it verifies the connection IP. Do not grant
-- INSERT to anon or authenticated: that would let clients skip the IP limit.
DROP POLICY IF EXISTS "Anyone can join the waitlist" ON public.waitlist_signups;
REVOKE ALL ON public.waitlist_signups FROM anon, authenticated;
GRANT SELECT, INSERT ON public.waitlist_signups TO service_role;

NOTIFY pgrst, 'reload schema';
