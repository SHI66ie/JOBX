-- ============================================================
-- JOMP - Waitlist signups: one spot per device instead of per IP
-- Migration: 20261219_waitlist_device_limit.sql
-- Run after 20261207_waitlist_signups.sql, 20261216_waitlist_ip_limit.sql
-- and 20261216_waitlist_server_only.sql.
-- Safe and idempotent to run in the Supabase SQL Editor
-- ============================================================

-- The /waitlist server action hashes a device cookie and stores the hash here.
ALTER TABLE public.waitlist_signups
  ADD COLUMN IF NOT EXISTS device_hash TEXT;

-- Drop the per-network (IP) limit so people on the same network can each join.
DROP INDEX IF EXISTS public.waitlist_signups_ip_hash_key;

-- One row per hashed device id. Existing rows keep device_hash NULL so they
-- do not block anyone.
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_signups_device_hash_key
  ON public.waitlist_signups (device_hash)
  WHERE device_hash IS NOT NULL;

NOTIFY pgrst, 'reload schema';
