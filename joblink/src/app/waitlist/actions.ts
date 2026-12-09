"use server";

import { createClient } from "@/utils/supabase/server";

type Role = "applicant" | "employer";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Persists a waitlist signup in Supabase. The waitlist is public, so this runs
 * with the anon key against the insert-only RLS policy on waitlist_signups.
 */
export async function joinWaitlist(input: { email: string; role: Role }): Promise<{ error?: string }> {
  const email = String(input.email || "").trim().toLowerCase();
  const role: Role = input.role === "employer" ? "employer" : "applicant";

  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    return { error: "Enter a valid email address." };
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) {
    console.error("Waitlist: Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).");
    return { error: "We couldn't save your spot right now. Please try again in a moment." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("waitlist_signups").insert({ email, role, source: "waitlist" });

  // Unique violation means this address is already on the list - that is success.
  if (error && error.code !== "23505") {
    console.error("Waitlist: could not save signup:", error);
    return {
      error:
        error.code === "42P01" || /relation .* does not exist/i.test(error.message)
          ? "The waitlist isn't set up yet. Please try again later."
          : "We couldn't save your spot right now. Please try again in a moment.",
    };
  }

  return {};
}
