-- Bulky candidate profile fields (bio, title, skills, resume_url) used to be
-- duplicated into auth.users.raw_user_meta_data, which Supabase embeds into the
-- access-token JWT cookie on every request. Move any legacy metadata values onto
-- public.users and strip those keys from raw_user_meta_data so returning
-- browsers stay well under Netlify's request header limit.
--   supabase db query --remote -f supabase/migrations/20261209_slim_profile_metadata.sql
BEGIN;

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS bio TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS skills TEXT[] DEFAULT '{}'::TEXT[];
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS resume_url TEXT;

-- Ensure every auth user has a public.users row before backfilling.
INSERT INTO public.users (id, email, first_name, last_name, role)
SELECT
  a.id,
  a.email,
  COALESCE(a.raw_user_meta_data->>'first_name', ''),
  COALESCE(a.raw_user_meta_data->>'last_name', ''),
  COALESCE(NULLIF(a.raw_user_meta_data->>'role', ''), 'candidate')
FROM auth.users AS a
ON CONFLICT (id) DO NOTHING;

-- Backfill any non-empty profile fields still sitting only in auth metadata.
UPDATE public.users AS u
SET
  bio = COALESCE(NULLIF(u.bio, ''), NULLIF(trim(a.raw_user_meta_data->>'bio'), '')),
  title = COALESCE(NULLIF(u.title, ''), NULLIF(trim(a.raw_user_meta_data->>'title'), '')),
  resume_url = COALESCE(NULLIF(u.resume_url, ''), NULLIF(trim(a.raw_user_meta_data->>'resume_url'), '')),
  skills = CASE
    WHEN COALESCE(array_length(u.skills, 1), 0) > 0 THEN u.skills
    WHEN jsonb_typeof(a.raw_user_meta_data->'skills') = 'array' THEN
      ARRAY(
        SELECT trim(elem)
        FROM jsonb_array_elements_text(a.raw_user_meta_data->'skills') AS elem
        WHERE trim(elem) <> ''
      )
    WHEN jsonb_typeof(a.raw_user_meta_data->'skills') = 'string'
      AND NULLIF(trim(a.raw_user_meta_data->>'skills'), '') IS NOT NULL THEN
      ARRAY(
        SELECT trim(elem)
        FROM unnest(string_to_array(a.raw_user_meta_data->>'skills', ',')) AS elem
        WHERE trim(elem) <> ''
      )
    ELSE u.skills
  END
FROM auth.users AS a
WHERE a.id = u.id
  AND a.raw_user_meta_data ?| ARRAY['bio', 'title', 'skills', 'resume_url'];

-- Remove bulky profile keys from auth metadata so existing sessions shrink on refresh.
UPDATE auth.users AS a
SET raw_user_meta_data = a.raw_user_meta_data - 'bio' - 'title' - 'skills' - 'resume_url'
WHERE a.raw_user_meta_data ?| ARRAY['bio', 'title', 'skills', 'resume_url'];

NOTIFY pgrst, 'reload schema';
COMMIT;

-- Verify: expect metadata_leftovers = 0 after applying.
SELECT
  (SELECT count(*) FROM public.users WHERE NULLIF(bio, '') IS NOT NULL) AS with_bio,
  (SELECT count(*) FROM public.users WHERE NULLIF(title, '') IS NOT NULL) AS with_title,
  (SELECT count(*) FROM public.users WHERE COALESCE(array_length(skills, 1), 0) > 0) AS with_skills,
  (SELECT count(*) FROM public.users WHERE NULLIF(resume_url, '') IS NOT NULL) AS with_resume,
  (SELECT count(*) FROM auth.users WHERE raw_user_meta_data ?| ARRAY['bio', 'title', 'skills', 'resume_url']) AS metadata_leftovers;
