-- ============================================================
-- JOMP - Waitlist signups: server-only inserts
-- Migration: 20261216_waitlist_server_only.sql
-- Safe and idempotent to run in the Supabase SQL Editor
-- ============================================================

ALTER TABLE public.waitlist_signups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can join the waitlist" ON public.waitlist_signups;
REVOKE ALL ON TABLE public.waitlist_signups FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';
