import Link from "next/link";
import { AuthHeading, AuthShell } from "@/components/auth/auth-shell";
import { getSignupSetting } from "@/lib/app-settings";
import SignupFormPage from "./signup-form";

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  const { enabled } = await getSignupSetting();

  if (!enabled) {
    return (
      <AuthShell
        alternate={{ prompt: "Already have an account?", label: "Sign in", href: "/login" }}
        showcase={{
          title: "Your next role starts here.",
          body: "Existing accounts are still open. Sign in to keep going.",
        }}
      >
        <AuthHeading
          title="New signups are paused"
          description="We are not accepting new accounts right now. Existing users can still sign in."
        />
        <div className="auth-rise mt-8 space-y-3 [animation-delay:120ms]">
          <Link
            href="/login"
            className="flex h-11 w-full items-center justify-center rounded-xl bg-brand text-sm font-medium text-brand-fg shadow-[0_1px_2px_rgba(1,34,79,0.2),inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors duration-200 hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          >
            Sign in
          </Link>
          <Link
            href="/"
            className="flex h-11 w-full items-center justify-center rounded-xl border border-neutral-200 bg-surface text-sm font-medium text-neutral-800 transition-colors duration-200 hover:border-neutral-300 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          >
            Back to home
          </Link>
        </div>
      </AuthShell>
    );
  }

  return <SignupFormPage />;
}
