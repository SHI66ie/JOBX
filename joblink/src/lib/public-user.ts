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

/** Checks whether a PostgREST / Postgres error is caused by an unmigrated column. */
export function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  const code = String(error?.code || "");
  const message = String(error?.message || "");
  return code === "42703" || code === "PGRST204" || /column .* does not exist/i.test(message);
}

/** Turns Postgres / PostgREST errors into something safe to show users. */
export function publicErrorMessage(
  error: { message?: string; code?: string } | null | undefined,
  fallback: string,
  entity: "company" | "profile" = "company",
) {
  const message = String(error?.message || "");
  const code = String(error?.code || "");
  const table = entity === "company" ? "companies" : "users";
  const label = entity === "company" ? "company profile" : "profile";

  if (code === "23503" || /foreign key/i.test(message)) {
    return "Your account profile is not in the database yet. Refresh and try again.";
  }
  if (code === "42501" || /row-level security/i.test(message) || /permission denied/i.test(message)) {
    return `You do not have permission to save this ${label}. Check Supabase RLS policies on ${table}.`;
  }
  if (code === "23505" || /duplicate key/i.test(message)) {
    return `A ${label} already exists for this account.`;
  }
  if (/column .* does not exist/i.test(message)) {
    return `The ${table} table is missing a column. Run joblink/supabase/schema.sql in Supabase.`;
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
  const isAdmin = user.user_metadata?.role === "admin";
  const payload = {
    id: user.id,
    email: user.email || null,
    first_name: fields.first_name || user.user_metadata?.first_name || "",
    last_name: fields.last_name || user.user_metadata?.last_name || "",
    role: isAdmin ? "admin" : fields.role || "employer",
  };

  const { error } = await supabase.from("users").upsert(payload, { onConflict: "id" });
  if (!error) return;

  const insertAttempt = await supabase.from("users").insert(payload);
  if (!insertAttempt.error) return;

  const { error: updateError } = await supabase
    .from("users")
    .update({
      first_name: payload.first_name,
      last_name: payload.last_name,
      ...(isAdmin ? {} : { role: payload.role }),
    })
    .eq("id", user.id);

  if (updateError) {
    console.warn("Could not ensure public.users row:", updateError.message);
  }
}

/**
 * Loads the candidate's profile from `public.users`, falling back to legacy
 * `user_metadata` entries so un-migrated accounts still work seamlessly.
 */
export async function loadCandidateProfile(supabase: ServerClient, user: User): Promise<CandidateProfile> {
  const { data: row, error } = await supabase
    .from("users")
    .select("first_name, last_name, title, bio, skills, resume_url")
    .eq("id", user.id)
    .maybeSingle();

  if (!error) {
    return candidateProfileFromRowAndMeta(row, user.user_metadata);
  }

  console.warn("Could not load candidate profile from public.users:", error.message);

  if (isMissingColumnError(error)) {
    const { data: basicRow } = await supabase
      .from("users")
      .select("first_name, last_name, bio")
      .eq("id", user.id)
      .maybeSingle();
    return candidateProfileFromRowAndMeta(basicRow, user.user_metadata);
  }

  return candidateProfileFromRowAndMeta(null, user.user_metadata);
}

/**
 * Saves candidate profile fields onto `public.users` (keeping bulky profile
 * fields out of the Supabase JWT cookie) and clears any legacy copies from
 * `user_metadata`. Falls back to `user_metadata` only when profile columns are
 * not yet migrated on `public.users`.
 */
export async function persistCandidateProfile(
  supabase: ServerClient,
  user: User,
  profileFields: CandidateProfileFields,
  authMeta: Record<string, unknown> = {},
): Promise<{ error?: string }> {
  const isAdmin = user.user_metadata?.role === "admin";
  const dbFields: CandidateProfileFields = isAdmin
    ? { ...profileFields, role: undefined }
    : profileFields;
  if (isAdmin) {
    delete dbFields.role;
  }

  const { data: updatedRow, error: updateError } = await supabase
    .from("users")
    .update(dbFields)
    .eq("id", user.id)
    .select("id")
    .maybeSingle();

  let dbError = updateError;
  let usersSaved = !updateError && Boolean(updatedRow);

  if (!updateError && !updatedRow) {
    await ensurePublicUser(supabase, user, {
      first_name: profileFields.first_name,
      last_name: profileFields.last_name,
      role: profileFields.role || "candidate",
    });
    const { data: retriedRow, error: retryError } = await supabase
      .from("users")
      .update(dbFields)
      .eq("id", user.id)
      .select("id")
      .maybeSingle();
    dbError = retryError;
    usersSaved = !retryError && Boolean(retriedRow);
  }

  if (dbError) {
    console.warn("Could not persist candidate profile on public.users:", dbError.message);
    if (!isMissingColumnError(dbError)) {
      return { error: publicErrorMessage(dbError, "Could not save your profile. Please try again.", "profile") };
    }
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const nextMeta: Record<string, unknown> = { ...authMeta };
  if (isAdmin && "role" in nextMeta) {
    nextMeta.role = "admin";
  }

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
