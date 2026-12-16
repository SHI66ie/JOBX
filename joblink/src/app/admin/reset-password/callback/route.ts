import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

function loginError(origin: string, message: string) {
  const url = new URL("/admin/login", origin);
  url.searchParams.set("message", message);
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");

  const linkError =
    url.searchParams.get("error_description") || url.searchParams.get("error");
  if (linkError) {
    return loginError(origin, `Password reset link failed: ${linkError}`);
  }

  const supabase = await createClient();

  let verified = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error("Admin reset code exchange failed:", error.message);
      return loginError(origin, "This reset link is invalid or expired. Request a new one.");
    }
    verified = true;
  } else if (tokenHash && type === "recovery") {
    const { error } = await supabase.auth.verifyOtp({
      type: "recovery",
      token_hash: tokenHash,
    });
    if (error) {
      console.error("Admin reset token verification failed:", error.message);
      return loginError(origin, "This reset link is invalid or expired. Request a new one.");
    }
    verified = true;
  }

  if (!verified) {
    return loginError(origin, "This reset link is invalid or expired. Request a new one.");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return loginError(origin, "Could not verify the reset link. Request a new one.");
  }

  const { data: profile } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    await supabase.auth.signOut();
    return loginError(origin, "Access denied. This area is for admins only.");
  }

  return NextResponse.redirect(new URL("/admin/reset-password", origin));
}
