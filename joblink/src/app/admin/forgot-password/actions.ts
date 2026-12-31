"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function forgotUrl(message: string) {
  return `/admin/forgot-password?message=${encodeURIComponent(message)}`;
}

export async function adminRequestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();

  if (!EMAIL_RE.test(email)) {
    redirect(forgotUrl("Enter a valid email address."));
  }

  const origin = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://jomponline.com").replace(
    /\/+$/,
    "",
  );

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/admin/reset-password/callback`,
  });

  if (error) {
    console.error("Admin password reset request failed:", error.message);
    const message = /rate limit|too many|security/i.test(error.message)
      ? "Too many reset requests. Wait a few minutes and try again."
      : "Could not send the reset email. Try again later.";
    redirect(forgotUrl(message));
  }

  redirect(
    forgotUrl(
      "If an admin account exists for that email, a reset link has been sent. Check your email and spam folder.",
    ),
  );
}
