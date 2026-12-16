export type CandidateProfile = {
  firstName: string;
  lastName: string;
  title: string;
  bio: string;
  skills: string[];
  resumeUrl: string;
};

export type ProfileCheck = { id: "title" | "bio" | "skills" | "resume"; done: boolean; missing: string };
export type ProfileStrength = { percent: number; missing: string[]; checks: ProfileCheck[] };

export type CandidateProfileRow = {
  first_name?: string | null;
  last_name?: string | null;
  title?: string | null;
  bio?: string | null;
  skills?: string[] | string | null;
  resume_url?: string | null;
};

/** Deduplicates skills case-insensitively while preserving first-seen casing. */
export function mergeSkills(...lists: ReadonlyArray<ReadonlyArray<string> | undefined | null>): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const list of lists) {
    if (!list) continue;
    for (const raw of list) {
      const clean = String(raw ?? "").trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(clean);
    }
  }
  return merged;
}

function parseSkills(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return mergeSkills(raw.map(String));
  }
  return mergeSkills(String(raw || "").split(","));
}

function pickText(rowValue: unknown, metaValue: unknown): string {
  if (typeof rowValue === "string" && rowValue.trim() !== "") return rowValue;
  if (typeof metaValue === "string" && metaValue.trim() !== "") return metaValue;
  if (typeof rowValue === "string") return rowValue;
  return typeof metaValue === "string" ? metaValue : "";
}

/** Reads the candidate profile out of Supabase auth metadata. */
export function candidateProfileFromMeta(meta: Record<string, unknown> | undefined | null): CandidateProfile {
  const data = meta ?? {};
  return {
    firstName: String(data.first_name || ""),
    lastName: String(data.last_name || ""),
    title: String(data.title || ""),
    bio: String(data.bio || ""),
    skills: parseSkills(data.skills),
    resumeUrl: String(data.resume_url || ""),
  };
}

/**
 * Prefers profile fields stored on `public.users` and falls back to legacy
 * values still sitting in `auth.users.user_metadata`.
 */
export function candidateProfileFromRowAndMeta(
  row: CandidateProfileRow | undefined | null,
  meta: Record<string, unknown> | undefined | null,
): CandidateProfile {
  const data = meta ?? {};
  const rowSkills = parseSkills(row?.skills);
  const metaSkills = parseSkills(data.skills);

  return {
    firstName: pickText(row?.first_name, data.first_name),
    lastName: pickText(row?.last_name, data.last_name),
    title: pickText(row?.title, data.title),
    bio: pickText(row?.bio, data.bio),
    skills: rowSkills.length > 0 ? rowSkills : metaSkills,
    resumeUrl: pickText(row?.resume_url, data.resume_url),
  };
}

/** Four equal parts: title, bio, 3+ skills, CV. */
export function profileStrength(profile: Pick<CandidateProfile, "title" | "bio" | "skills" | "resumeUrl">): ProfileStrength {
  const checks: ProfileCheck[] = [
    { id: "title", done: Boolean(profile.title.trim()), missing: "Add a professional title" },
    { id: "bio", done: profile.bio.trim().length >= 20, missing: "Write a short bio" },
    { id: "skills", done: profile.skills.length >= 3, missing: "Add at least 3 skills" },
    { id: "resume", done: Boolean(profile.resumeUrl), missing: "Upload your CV" },
  ];
  const done = checks.filter((check) => check.done).length;
  return {
    percent: Math.round((done / checks.length) * 100),
    missing: checks.filter((check) => !check.done).map((check) => check.missing),
    checks,
  };
}
