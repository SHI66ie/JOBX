import { isMissingTableError } from "@/lib/admin-format";
import { createAdminClient } from "@/utils/supabase/admin";

export const SIGNUPS_ENABLED_KEY = "signups_enabled";

export type SignupSetting = {
  enabled: boolean;
  ready: boolean;
};

/**
 * Reads the public signup switch from app_settings.
 * Missing table or read errors keep signups open so the site does not lock
 * everyone out before the migration is applied.
 */
export async function getSignupSetting(): Promise<SignupSetting> {
  try {
    const admin = await createAdminClient();
    const { data, error } = await admin
      .from("app_settings")
      .select("value")
      .eq("key", SIGNUPS_ENABLED_KEY)
      .maybeSingle();

    if (error) {
      if (!isMissingTableError(error)) {
        console.warn("Signup setting read failed:", error.message);
      }
      return { enabled: true, ready: false };
    }

    return { enabled: data?.value !== false, ready: true };
  } catch (err) {
    console.warn(
      "Signup setting read failed:",
      err instanceof Error ? err.message : err,
    );
    return { enabled: true, ready: false };
  }
}

export async function isSignupEnabled(): Promise<boolean> {
  return (await getSignupSetting()).enabled;
}
