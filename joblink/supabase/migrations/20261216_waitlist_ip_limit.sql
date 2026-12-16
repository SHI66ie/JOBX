-- ============================================================
-- JOMP - Waitlist signups: one spot per IP address
-- Migration: 20261216_waitlist_ip_limit.sql
-- Safe and idempotent to run in the Supabase SQL Editor
-- ============================================================

ALTER TABLE public.waitlist_signups
  ADD COLUMN IF NOT EXISTS ip_hash TEXT;

-- One row per hashed IP address. NULL values are allowed so local/preview
-- requests without an IP header do not block each other.
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_signups_ip_hash_key
  ON public.waitlist_signups (ip_hash)
  WHERE ip_hash IS NOT NULL;

NOTIFY pgrst, 'reload schema';
