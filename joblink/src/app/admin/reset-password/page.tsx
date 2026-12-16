import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { AuthHeading, AuthShell } from "@/components/auth/auth-shell";
import AdminResetPasswordForm from "./AdminResetPasswordForm";

export const metadata = {
  title: "Set New Admin Password",
  robots: { index: false, follow: false },
};

export default async function AdminResetPasswordPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(
      "/admin/login?message=Open+the+reset+link+in+your+email+to+set+a+new+password.",
    );
  }

  const { data: profile } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    redirect("/admin/login?message=Access+denied.+This+area+is+for+admins+only.");
  }

  return (
    <AuthShell
      alternate={{ prompt: "Back to", label: "admin sign in", href: "/admin/login" }}
      showcase={{
        title: "Set a new password.",
        body: "Choose a new password for your admin account. You can sign in with it right away.",
      }}
    >
      <AuthHeading
        title="Set a new password"
        description={`Choose a new password for ${user.email || "your admin account"}.`}
      />
      <AdminResetPasswordForm />
    </AuthShell>
  );
}
