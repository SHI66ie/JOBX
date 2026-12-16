-- Harden auth user sync triggers, fix users_role_check for admin accounts,
-- lock down SECURITY DEFINER function execution, and drop duplicate jobs index.
--   supabase db query --remote -f supabase/migrations/20261216_harden_triggers_and_advisors.sql
BEGIN;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email, first_name, last_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'first_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'last_name', ''),
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'role', ''), 'candidate')
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    first_name = COALESCE(NULLIF(EXCLUDED.first_name, ''), public.users.first_name),
    last_name = COALESCE(NULLIF(EXCLUDED.last_name, ''), public.users.last_name),
    role = COALESCE(NULLIF(EXCLUDED.role, ''), public.users.role),
    updated_at = timezone('utc'::text, now());
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'handle_new_user failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_user_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.users
  SET
    email = NEW.email,
    first_name = COALESCE(NULLIF(NEW.raw_user_meta_data->>'first_name', ''), public.users.first_name),
    last_name = COALESCE(NULLIF(NEW.raw_user_meta_data->>'last_name', ''), public.users.last_name),
    role = COALESCE(NULLIF(NEW.raw_user_meta_data->>'role', ''), public.users.role),
    updated_at = timezone('utc'::text, now())
  WHERE id = NEW.id;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'handle_user_update failed: %', SQLERRM;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.update_updated_at_column() SET search_path = public;

-- Trigger functions should never be callable directly over PostgREST RPC.
REVOKE ALL ON FUNCTION public.protect_user_role() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_user_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- Remove duplicate company_id index on public.jobs (idx_jobs_company_id remains).
DROP INDEX IF EXISTS public.jobs_company_id_idx;

NOTIFY pgrst, 'reload schema';
COMMIT;
