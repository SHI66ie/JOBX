-- ============================================================
-- JOMP - Admin signup control
-- Migration: 20261218_signup_control.sql
-- Safe and idempotent to run in the Supabase SQL Editor.
-- ============================================================

-- Small server-only settings table. The admin settings page toggles the
-- signups_enabled row. Public signup pages and actions read it on the server.
CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_by UUID REFERENCES public.users(id) ON DELETE SET NULL
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_settings FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.app_settings TO service_role;

-- New signups are open by default.
INSERT INTO public.app_settings (key, value)
VALUES ('signups_enabled', 'true'::jsonb)
ON CONFLICT (key) DO NOTHING;

NOTIFY pgrst, 'reload schema';
