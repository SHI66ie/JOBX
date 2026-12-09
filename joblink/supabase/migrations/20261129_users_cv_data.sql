-- The structured CV JSON used to live in auth.users.user_metadata. Supabase embeds
-- user_metadata in the access-token JWT, so that JSON was re-sent (chunked) in the
-- session cookie on every request. Large CVs pushed the Cookie header past
-- Netlify's ~16 KB request limit, where requests die with an empty HTTP 400 — a
-- blank white page that a reload can never fix. Keep it on the users row instead.
--   supabase db query --remote -f supabase/migrations/20261129_users_cv_data.sql
BEGIN;

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS cv_data JSONB;

-- Move what users already saved, without overwriting anything newer.
UPDATE public.users AS u
SET cv_data = a.raw_user_meta_data->'saved_cv_data'
FROM auth.users AS a
WHERE a.id = u.id
  AND u.cv_data IS NULL
  AND a.raw_user_meta_data ? 'saved_cv_data';

-- Drop the legacy copy so existing sessions shrink on their next token refresh.
UPDATE auth.users AS a
SET raw_user_meta_data = a.raw_user_meta_data - 'saved_cv_data'
WHERE a.raw_user_meta_data ? 'saved_cv_data';

NOTIFY pgrst, 'reload schema';
COMMIT;

-- Verify: expect cv_data in the column list, a count of moved CVs, and 0 leftovers
-- still sitting in auth metadata.
SELECT string_agg(column_name, ', ' ORDER BY ordinal_position) AS columns,
       (SELECT count(*) FROM public.users WHERE cv_data IS NOT NULL) AS with_cv_data,
       (SELECT count(*) FROM auth.users WHERE raw_user_meta_data ? 'saved_cv_data') AS metadata_leftovers
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'users';
