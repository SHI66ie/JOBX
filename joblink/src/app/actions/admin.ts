"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { logActivity } from "@/lib/admin-events";
import { isMissingTableError } from "@/lib/admin-format";

// ---------------------------------------------------------------------------
// Auth guard — only admins may call these actions
// ---------------------------------------------------------------------------
async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("Unauthenticated");

  const { data } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .single();

  if (data?.role !== "admin") throw new Error("Forbidden");

  return {
    user,
    adminClient: await createAdminClient(),
  };
}

// ---------------------------------------------------------------------------
// Companies — verify / unverify
// ---------------------------------------------------------------------------
export async function actionSetCompanyVerification(
  companyId: string,
  status: "verified" | "unverified" | "suspended"
) {
  if (!companyId) throw new Error("Missing companyId");

  const { user, adminClient } = await requireAdmin();

  const { error } = await adminClient
    .from("companies")
    .update({ verification_status: status })
    .eq("id", companyId);

  if (error) throw new Error(error.message);

  await logActivity({
    userId: user.id,
    userEmail: user.email,
    userRole: "admin",
    eventType: "admin_action",
    description: `Set company verification to ${status}`,
    metadata: { company_id: companyId, status },
  });

  revalidatePath("/admin/companies");
  revalidatePath("/admin");
}

// ---------------------------------------------------------------------------
// Jobs — set status (published / draft / closed)
// ---------------------------------------------------------------------------
export async function actionSetJobStatus(
  jobId: string,
  status: "published" | "draft" | "closed"
) {
  if (!jobId) throw new Error("Missing jobId");

  const { user, adminClient } = await requireAdmin();

  const { error } = await adminClient
    .from("jobs")
    .update({ status })
    .eq("id", jobId);

  if (error) throw new Error(error.message);

  await logActivity({
    userId: user.id,
    userEmail: user.email,
    userRole: "admin",
    eventType: "admin_action",
    description: `Set job status to ${status}`,
    metadata: { job_id: jobId, status },
  });

  revalidatePath("/admin/jobs");
  revalidatePath("/admin");
}

// ---------------------------------------------------------------------------
// Users — set role (suspend = set role to 'suspended', or restore to previous)
// ---------------------------------------------------------------------------
export async function actionSetUserRole(
  userId: string,
  role: "candidate" | "employer" | "admin" | "suspended"
) {
  if (!userId) throw new Error("Missing userId");

  const { user, adminClient } = await requireAdmin();

  const { error } = await adminClient
    .from("users")
    .update({ role })
    .eq("id", userId);

  if (error) throw new Error(error.message);

  await logActivity({
    userId: user.id,
    userEmail: user.email,
    userRole: "admin",
    eventType: "admin_action",
    description: `Set a user role to ${role}`,
    metadata: { target_user_id: userId, role },
  });

  revalidatePath("/admin/users");
  revalidatePath("/admin");
}

// ---------------------------------------------------------------------------
// Settings — create a user account
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CREATE_ROLES = ["candidate", "employer", "admin"] as const;

type AdminFormState = { ok: boolean; message: string };

export async function actionCreateUser(
  _prevState: AdminFormState | null,
  formData: FormData
): Promise<AdminFormState> {
  try {
    const email = String(formData.get("email") ?? "").trim().toLowerCase();
    const password = String(formData.get("password") ?? "");
    const firstName = String(formData.get("first_name") ?? "").trim().slice(0, 80);
    const lastName = String(formData.get("last_name") ?? "").trim().slice(0, 80);
    const role = String(formData.get("role") ?? "candidate");

    if (!EMAIL_RE.test(email)) {
      return { ok: false, message: "Enter a valid email address." };
    }
    if (password.length < 8) {
      return { ok: false, message: "The password must have at least 8 characters." };
    }
    if (password.length > 72) {
      return { ok: false, message: "The password must have 72 characters or fewer." };
    }
    if (!CREATE_ROLES.includes(role as (typeof CREATE_ROLES)[number])) {
      return { ok: false, message: "Choose a valid role." };
    }
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return {
        ok: false,
        message: "The server key is missing. Add SUPABASE_SERVICE_ROLE_KEY to create users.",
      };
    }

    const { user, adminClient } = await requireAdmin();

    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { first_name: firstName, last_name: lastName, role },
    });

    if (createError || !created.user) {
      const raw = createError?.message ?? "Could not create the user.";
      if (/already|registered|exists/i.test(raw)) {
        return { ok: false, message: "An account with this email already exists." };
      }
      return { ok: false, message: raw };
    }

    // The signup trigger normally creates the profile row. Upsert keeps the
    // profile and role correct even if the trigger is missing or fails.
    const { error: profileError } = await adminClient.from("users").upsert(
      {
        id: created.user.id,
        email,
        first_name: firstName,
        last_name: lastName,
        role,
      },
      { onConflict: "id" }
    );

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      userRole: "admin",
      eventType: "admin_action",
      description: `Created a ${role} account for ${email}`,
      metadata: {
        action: "create_user",
        target_user_id: created.user.id,
        target_email: email,
        role,
      },
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin/settings");
    revalidatePath("/admin/activity");
    revalidatePath("/admin");

    if (profileError) {
      console.warn("User profile upsert failed:", profileError.message);
      return {
        ok: true,
        message: `Account created for ${email}, but the profile could not be saved. Check the users list.`,
      };
    }

    return { ok: true, message: `Account created for ${email}.` };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not create the user.";
    if (message === "Unauthenticated" || message === "Forbidden") {
      return { ok: false, message: "Admin access required. Sign in again." };
    }
    return { ok: false, message };
  }
}

// ---------------------------------------------------------------------------
// Settings — change the signed-in admin password
// ---------------------------------------------------------------------------
export async function actionChangePassword(
  _prevState: AdminFormState | null,
  formData: FormData
): Promise<AdminFormState> {
  try {
    const currentPassword = String(formData.get("current_password") ?? "");
    const newPassword = String(formData.get("new_password") ?? "");
    const confirmPassword = String(formData.get("confirm_password") ?? "");

    if (!currentPassword) {
      return { ok: false, message: "Enter your current password." };
    }
    if (newPassword.length < 8) {
      return { ok: false, message: "The new password must have at least 8 characters." };
    }
    if (newPassword.length > 72) {
      return { ok: false, message: "The new password must have 72 characters or fewer." };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, message: "The new passwords do not match." };
    }
    if (newPassword === currentPassword) {
      return { ok: false, message: "Choose a new password that is different from the current one." };
    }
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return {
        ok: false,
        message: "The server key is missing. Add SUPABASE_SERVICE_ROLE_KEY to change passwords.",
      };
    }

    const { user, adminClient } = await requireAdmin();
    if (!user.email) {
      return { ok: false, message: "This account has no email address." };
    }

    // Confirm the current password before changing it.
    const supabase = await createClient();
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (verifyError) {
      return { ok: false, message: "Current password is incorrect." };
    }

    const { error: updateError } = await adminClient.auth.admin.updateUserById(user.id, {
      password: newPassword,
    });
    if (updateError) {
      return { ok: false, message: updateError.message };
    }

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      userRole: "admin",
      eventType: "admin_action",
      description: "Changed their own password",
      metadata: { action: "change_password", target_user_id: user.id, self: true },
    });

    revalidatePath("/admin/settings");
    revalidatePath("/admin/activity");

    return { ok: true, message: "Your password has been updated." };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not change the password.";
    if (message === "Unauthenticated" || message === "Forbidden") {
      return { ok: false, message: "Admin access required. Sign in again." };
    }
    return { ok: false, message };
  }
}

// ---------------------------------------------------------------------------
// Signup switch
// ---------------------------------------------------------------------------
export async function actionSetSignupsEnabled(
  _prev: { ok: boolean; message: string } | null,
  formData: FormData
) {
  try {
    const raw = String(formData.get("enabled") ?? "");
    if (raw !== "true" && raw !== "false") {
      return { ok: false, message: "Invalid signup setting." };
    }
    const enabled = raw === "true";

    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return {
        ok: false,
        message: "SUPABASE_SERVICE_ROLE_KEY is not set on the server. Add it and try again.",
      };
    }

    const { user, adminClient } = await requireAdmin();

    const { error } = await adminClient.from("app_settings").upsert(
      {
        key: "signups_enabled",
        value: enabled,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      },
      { onConflict: "key" }
    );

    if (error) {
      if (isMissingTableError(error)) {
        return {
          ok: false,
          message:
            "The app_settings table is not ready. Run supabase/migrations/20261218_signup_control.sql in the Supabase SQL Editor.",
        };
      }
      return { ok: false, message: error.message || "Could not save the signup setting." };
    }

    await logActivity({
      userId: user.id,
      userEmail: user.email,
      userRole: "admin",
      eventType: "admin_action",
      description: enabled ? "Resumed new signups" : "Paused new signups",
      metadata: { action: "set_signups_enabled", enabled },
    });

    revalidatePath("/admin/settings");
    revalidatePath("/signup");
    revalidatePath("/admin/activity");
    revalidatePath("/admin");

    return {
      ok: true,
      message: enabled
        ? "New signups are open again."
        : "New signups are paused. Existing users can still sign in.",
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not save the signup setting.";
    if (message === "Unauthenticated" || message === "Forbidden") {
      return { ok: false, message: "Admin access required. Sign in again." };
    }
    return { ok: false, message };
  }
}
