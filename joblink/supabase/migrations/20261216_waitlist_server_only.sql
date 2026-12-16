-- ============================================================
-- JOMP - Waitlist signups: server-only inserts
-- Migration: 20261216_waitlist_server_only.sql
-- Run after 20261207_waitlist_signups.sql and 20261216_waitlist_ip_limit.sql
-- Safe and idempotent to run in the Supabase SQL Editor
-- ============================================================

ALTER TABLE public.waitlist_signups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waitlist_signups
  ADD COLUMN IF NOT EXISTS ip_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_signups_ip_hash_key
  ON public.waitlist_signups (ip_hash)
  WHERE ip_hash IS NOT NULL;

-- Remove anonymous/authenticated insert access. The /waitlist server action
-- inserts with the service role key after it checks the IP from Netlify's
-- trusted connection header. Clients with the anon key can no longer write
-- directly to the table and skip the one-spot-per-IP rule.
DROP POLICY IF EXISTS "Anyone can join the waitlist" ON public.waitlist_signups;
REVOKE ALL ON public.waitlist_signups FROM anon, authenticated;
GRANT SELECT, INSERT ON public.waitlist_signups TO service_role;

NOTIFY pgrst, 'reload schema';
