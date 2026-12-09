import type { User } from "@supabase/supabase-js";
import type { createClient } from "@/utils/supabase/server";
import { candidateProfileFromRowAndMeta, type CandidateProfile } from "@/lib/profile";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export type CandidateProfileFields = {
  first_name?: string;
  last_name?: string;
  title?: string;
  bio?: string;
  skills?: string[];
  resume_url?: string;
  role?: string;
};

const BULKY_PROFILE_METADATA_KEYS = ["title", "bio", "skills", "resume_url"] as const;

/** Turns Postgres / PostgREST errors into something safe to show users. */
export function publicErrorMessage(error: { message?: string; code?: string } | null | undefined, fallback: string) {
  const message = String(error?.message || "");
  const code = String(error?.code || "");

  if (code === "23503" || /foreign key/i.test(message)) {
    return "Your account profile is not in the database yet. Refresh and try again.";
  }
  if (code === "42501" || /row-level security/i.test(message) || /permission denied/i.test(message)) {
    return "You do not have permission to save this company profile. Check Supabase RLS policies on companies.";
  }
  if (code === "23505" || /duplicate key/i.test(message)) {
    return "A company profile already exists for this account.";
  }
  if (/column .* does not exist/i.test(message)) {
    return "The companies table is missing a column. Run joblink/supabase/schema.sql in Supabase.";
  }
  if (/Server Components render/i.test(message)) {
    return fallback;
  }
  return message || fallback;
}

/** Makes sure the public.users row exists (companies.created_by references it). */
export async function ensurePublicUser(
  supabase: ServerClient,
  user: User,
  fields: { first_name?: string; last_name?: string; role?: string },
) {
  const payload = {
    id: user.id,
    email: user.email || null,
    first_name: fields.first_name || user.user_metadata?.first_name || "",
    last_name: fields.last_name || user.user_metadata?.last_name || "",
    role: fields.role || "employer",
  };

  const { error } = await supabase.from("users").upsert(payload, { onConflict: "id" });
  if (!error) return;

  const insertAttempt = await supabase.from("users").insert(payload);
  if (!insertAttempt.error) return;

  await supabase
    .from("users")
    .update({
      first_name: payload.first_name,
      last_name: payload.last_name,
      role: payload.role,
    })
    .eq("id", user.id);
}

/**
 * Loads the candidate's profile from `public.users`, falling back to legacy
 * `user_metadata` entries so un-migrated accounts still work seamlessly.
 */
export async function loadCandidateProfile(supabase: ServerClient, user: User): Promise<CandidateProfile> {
  const { data: row } = await supabase
    .from("users")
    .select("first_name, last_name, title, bio, skills, resume_url")
    .eq("id", user.id)
    .maybeSingle();

  return candidateProfileFromRowAndMeta(row, user.user_metadata);
}

/**
 * Saves candidate profile fields onto `public.users` (keeping bulky profile
 * fields out of the Supabase JWT cookie) and clears any legacy copies from
 * `user_metadata`. Falls back to `user_metadata` if the DB write fails.
 */
export async function persistCandidateProfile(
  supabase: ServerClient,
  user: User,
  profileFields: CandidateProfileFields,
  authMeta: Record<string, unknown> = {},
): Promise<{ error?: string }> {
  const { data: updatedRow, error: updateError } = await supabase
    .from("users")
    .update(profileFields)
    .eq("id", user.id)
    .select("id")
    .maybeSingle();

  let usersSaved = !updateError && Boolean(updatedRow);

  if (!updateError && !updatedRow) {
    await ensurePublicUser(supabase, user, {
      first_name: profileFields.first_name,
      last_name: profileFields.last_name,
      role: profileFields.role || "candidate",
    });
    const { data: retriedRow, error: retryError } = await supabase
      .from("users")
      .update(profileFields)
      .eq("id", user.id)
      .select("id")
      .maybeSingle();
    usersSaved = !retryError && Boolean(retriedRow);
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const nextMeta: Record<string, unknown> = { ...authMeta };

  if (usersSaved) {
    for (const key of BULKY_PROFILE_METADATA_KEYS) {
      if (key in meta && meta[key] !== null) {
        nextMeta[key] = null;
      }
    }
  } else {
    Object.assign(nextMeta, profileFields);
  }

  if (Object.keys(nextMeta).length > 0) {
    const { error: authError } = await supabase.auth.updateUser({ data: nextMeta });
    if (authError) {
      return { error: authError.message };
    }
  }

  return {};
}
