import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-auth";
import { AdminNav } from "@/components/admin/admin-nav";
import { adminSignOut } from "@/app/admin/login/actions";
import { JompMark, JompWordmark } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Admin Console",
  robots: { index: false, follow: false },
};

export default async function AdminProtectedLayout({ children }: { children: ReactNode }) {
  const session = await requireAdminPage();
  const hasAnalyticsKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link href="/admin" className="flex items-center gap-2" aria-label="Admin overview">
                <JompMark className="h-7 w-7" />
                <JompWordmark className="h-4 w-auto" />
              </Link>
              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
                Admin
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden text-xs text-muted-foreground sm:inline">
                {session.email}
              </span>
              <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                View site
              </Link>
              <form action={adminSignOut}>
                <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  Sign out
                </button>
              </form>
            </div>
          </div>
          <AdminNav />
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
        {!hasAnalyticsKey ? (
          <div className="rounded-xl border border-amber-300/70 bg-amber-50/60 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
            <strong className="font-semibold">Server key missing.</strong> Set{" "}
            <code className="rounded bg-black/5 px-1 py-0.5 text-xs dark:bg-white/10">
              SUPABASE_SERVICE_ROLE_KEY
            </code>{" "}
            in the server environment. Waitlist emails, activity, and AI analytics need it to read
            the protected tables.
          </div>
        ) : null}
        {children}
      </main>
    </div>
  );
}
