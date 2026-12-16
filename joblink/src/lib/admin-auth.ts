import type { User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

export type AdminSession = {
  user: User;
  email: string;
  firstName: string;
};

/**
 * Returns the signed-in admin, or null when the visitor is not an admin.
 * Always checks the role in public.users, never only user metadata.
 */
export async function getAdminSession(): Promise<AdminSession | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("users")
    .select("role, first_name")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") return null;

  return {
    user,
    email: user.email ?? "",
    firstName: profile.first_name || user.user_metadata?.first_name || "Admin",
  };
}

/** Redirects anyone who is not an admin to the dedicated admin sign-in page. */
export async function requireAdminPage(): Promise<AdminSession> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/admin/login");

  const { data: profile } = await supabase
    .from("users")
    .select("role, first_name")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    redirect("/admin/login?message=Admin+access+required");
  }

  return {
    user,
    email: user.email ?? "",
    firstName: profile.first_name || user.user_metadata?.first_name || "Admin",
  };
}
