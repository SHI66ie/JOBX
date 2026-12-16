-- ============================================================
-- JOMP - Admin activity and AI analytics
-- Migration: 20261217_admin_analytics.sql
-- Safe and idempotent to run in the Supabase SQL Editor
-- Run after the waitlist migrations.
-- ============================================================

-- One row for each user or system activity worth reviewing in /admin/activity.
CREATE TABLE IF NOT EXISTS public.activity_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  actor_email TEXT,
  actor_role TEXT,
  event_type TEXT NOT NULL,
  description TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  source_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE UNIQUE INDEX IF NOT EXISTS activity_events_source_key_key
  ON public.activity_events (source_key)
  WHERE source_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_activity_events_created_at
  ON public.activity_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_events_event_type
  ON public.activity_events (event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_events_actor_user_id
  ON public.activity_events (actor_user_id, created_at DESC);

-- One row for each AI tool call, used for latency and error analytics in /admin/ai.
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  user_email TEXT,
  user_role TEXT,
  tool TEXT NOT NULL,
  model TEXT,
  status TEXT NOT NULL CHECK (status IN ('success', 'error')),
  duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_created_at
  ON public.ai_usage_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_tool
  ON public.ai_usage_logs (tool, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_user_id
  ON public.ai_usage_logs (user_id, created_at DESC);

-- These tables are read only by the server-side admin pages. They use the
-- service role key, which bypasses RLS. No browser client can read them.
ALTER TABLE public.activity_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.activity_events FROM anon, authenticated;
REVOKE ALL ON public.ai_usage_logs FROM anon, authenticated;
GRANT SELECT, INSERT ON public.activity_events TO service_role;
GRANT SELECT, INSERT ON public.ai_usage_logs TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.activity_events_id_seq TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.ai_usage_logs_id_seq TO service_role;

-- Backfill existing records so the activity feed has history from day one.
-- source_key makes this safe to run again without creating duplicate rows.
INSERT INTO public.activity_events
  (actor_user_id, actor_email, actor_role, event_type, description, metadata, source_key, created_at)
SELECT
  u.id,
  u.email,
  COALESCE(u.role, 'candidate'),
  'user_joined',
  'Joined as ' || COALESCE(u.role, 'candidate'),
  jsonb_build_object('role', u.role),
  'user:' || u.id::text,
  u.created_at
FROM public.users u
WHERE u.created_at IS NOT NULL
ON CONFLICT (source_key) WHERE source_key IS NOT NULL DO NOTHING;

INSERT INTO public.activity_events
  (actor_user_id, actor_email, actor_role, event_type, description, metadata, source_key, created_at)
SELECT
  c.created_by,
  u.email,
  COALESCE(u.role, 'employer'),
  'company_created',
  'Created company profile: ' || c.name,
  jsonb_build_object('company_id', c.id, 'company_name', c.name),
  'company:' || c.id::text,
  c.created_at
FROM public.companies c
LEFT JOIN public.users u ON u.id = c.created_by
WHERE c.created_at IS NOT NULL
ON CONFLICT (source_key) WHERE source_key IS NOT NULL DO NOTHING;

INSERT INTO public.activity_events
  (actor_user_id, actor_email, actor_role, event_type, description, metadata, source_key, created_at)
SELECT
  j.employer_id,
  u.email,
  COALESCE(u.role, 'employer'),
  'job_posted',
  'Posted job: ' || j.title,
  jsonb_build_object(
    'job_id', j.id,
    'job_title', j.title,
    'status', j.status,
    'company_id', j.company_id
  ),
  'job:' || j.id::text,
  j.created_at
FROM public.jobs j
LEFT JOIN public.users u ON u.id = j.employer_id
WHERE j.created_at IS NOT NULL
ON CONFLICT (source_key) WHERE source_key IS NOT NULL DO NOTHING;

INSERT INTO public.activity_events
  (actor_user_id, actor_email, actor_role, event_type, description, metadata, source_key, created_at)
SELECT
  a.candidate_id,
  u.email,
  COALESCE(u.role, 'candidate'),
  'application_submitted',
  'Applied to ' || COALESCE(j.title, 'a job'),
  jsonb_build_object(
    'application_id', a.id,
    'job_id', a.job_id,
    'job_title', j.title,
    'status', a.status
  ),
  'application:' || a.id::text,
  a.created_at
FROM public.applications a
LEFT JOIN public.jobs j ON j.id = a.job_id
LEFT JOIN public.users u ON u.id = a.candidate_id
WHERE a.created_at IS NOT NULL
ON CONFLICT (source_key) WHERE source_key IS NOT NULL DO NOTHING;

DO $$
BEGIN
  IF to_regclass('public.waitlist_signups') IS NOT NULL THEN
    INSERT INTO public.activity_events
      (actor_email, actor_role, event_type, description, metadata, source_key, created_at)
    SELECT
      w.email,
      'applicant',
      'waitlist_signup',
      'Joined the waitlist',
      jsonb_build_object('source', w.source, 'role', w.role, 'waitlist_id', w.id),
      'waitlist:' || w.id::text,
      w.created_at
    FROM public.waitlist_signups w
    WHERE w.created_at IS NOT NULL
    ON CONFLICT (source_key) WHERE source_key IS NOT NULL DO NOTHING;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
