import Link from "next/link";
import { AuthHeading, AuthShell } from "@/components/auth/auth-shell";
import { FormMessage, SubmitButton, TextField } from "@/components/auth/auth-fields";
import { adminRequestPasswordReset } from "./actions";

export const metadata = {
  title: "Admin Password Reset",
  robots: { index: false, follow: false },
};

export default async function AdminForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>;
}) {
  const { message = null } = await searchParams;

  return (
    <AuthShell
      alternate={{ prompt: "Remembered your password?", label: "Admin sign in", href: "/admin/login" }}
      showcase={{
        title: "Admin access only.",
        body: "Enter the email for your admin account. You will get a link to set a new password.",
      }}
    >
      <AuthHeading
        title="Reset admin password"
        description="Enter your admin email. We will send you a link to set a new password."
      />

      <form
        action={adminRequestPasswordReset}
        className="auth-rise mt-9 space-y-5 [animation-delay:80ms]"
      >
        <TextField
          id="email"
          name="email"
          type="email"
          label="Admin email"
          placeholder="admin@jomponline.com"
          autoComplete="email"
          spellCheck={false}
          required
        />

        <FormMessage message={message} />

        <div className="pt-2">
          <SubmitButton label="Send reset link" pendingLabel="Sending…" />
        </div>
      </form>

      <p className="mt-6 text-center text-sm text-neutral-500">
        <Link
          href="/admin/login"
          className="rounded-sm font-medium text-neutral-900 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#01224F]"
        >
          ← Back to admin sign in
        </Link>
      </p>
    </AuthShell>
  );
}
