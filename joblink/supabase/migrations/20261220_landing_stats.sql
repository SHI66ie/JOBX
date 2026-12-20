-- ============================================================
-- JOMP - Landing page platform stats in one query
-- Migration: 20261220_landing_stats.sql
-- Safe and idempotent to run in the Supabase SQL Editor
-- ============================================================

-- Returns every number the public landing page needs in a single round trip:
-- totals plus the last 6 months of cumulative applicants and hires.
CREATE OR REPLACE FUNCTION public.get_landing_stats()
RETURNS JSONB
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
SET timezone = 'UTC'
AS $$
  WITH current_month AS (
    SELECT date_trunc('month', now()) AS start_month
  ),
  months AS (
    SELECT generate_series(
      c.start_month - make_interval(months => 5),
      c.start_month,
      interval '1 month'
    ) AS start_month
    FROM current_month c
  ),
  candidates AS (
    SELECT count(*) AS total FROM public.users WHERE role = 'candidate'
  ),
  employers AS (
    SELECT count(*) AS total FROM public.users WHERE role = 'employer'
  ),
  open_jobs AS (
    SELECT count(*) AS total FROM public.jobs WHERE status IN ('published', 'active')
  ),
  applications AS (
    SELECT
      count(*) AS total,
      count(*) FILTER (WHERE status = 'accepted') AS hires
    FROM public.applications
  ),
  history AS (
    SELECT
      m.start_month,
      to_char(m.start_month, 'Mon') AS label,
      (
        SELECT count(*) FROM public.users u
        WHERE u.role = 'candidate'
          AND u.created_at < m.start_month + interval '1 month'
      ) AS applicants,
      (
        SELECT count(*) FROM public.applications a
        WHERE a.status = 'accepted'
          AND a.created_at < m.start_month + interval '1 month'
      ) AS hires
    FROM months m
  )
  SELECT jsonb_build_object(
    'candidates', (SELECT total FROM candidates),
    'employers', (SELECT total FROM employers),
    'openJobs', (SELECT total FROM open_jobs),
    'applications', (SELECT total FROM applications),
    'hires', (SELECT hires FROM applications),
    'history', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('label', label, 'applicants', applicants, 'hires', hires)
        ORDER BY start_month
      )
      FROM history
    ), '[]'::JSONB)
  );
$$;

-- Only the server (service role) calls this. Anonymous and signed-in clients
-- cannot read platform totals directly.
REVOKE ALL ON FUNCTION public.get_landing_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_landing_stats() TO service_role;

NOTIFY pgrst, 'reload schema';
