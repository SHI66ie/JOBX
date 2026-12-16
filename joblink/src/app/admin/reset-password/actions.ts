"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { logActivity } from "@/lib/admin-events";

type ResetState = { error: string } | null;

export async function adminResetPassword(
  _prevState: ResetState,
  formData: FormData,
): Promise<ResetState> {
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirm_password") ?? "");

  if (password.length < 8) {
    return { error: "The new password must have at least 8 characters." };
  }
  if (password.length > 72) {
    return { error: "The new password must have 72 characters or fewer." };
  }
  if (password !== confirmPassword) {
    return { error: "The new passwords do not match." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Your reset session ended. Open the reset link in your email again." };
  }

  const { data: profile } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    return { error: "Admin access required. Sign in again." };
  }

  const { error } = await supabase.auth.updateUser({ password });

  if (error) {
    const message = /same password|different/i.test(error.message)
      ? "Choose a password that is different from your old password."
      : error.message;
    return { error: message };
  }

  await logActivity({
    userId: user.id,
    userEmail: user.email,
    userRole: "admin",
    eventType: "admin_action",
    description: "Reset their password by email",
    metadata: { action: "reset_password", target_user_id: user.id, self: true },
  });

  revalidatePath("/admin", "layout");
  redirect("/admin");
}
