import Link from "next/link";
import { createAdminClient } from "@/utils/supabase/admin";
import { buttonVariants } from "@/components/ui/button";
import {
  AdminEmptyState,
  AdminPageHeader,
  AdminSetupNotice,
  AdminStatCard,
} from "@/components/admin/admin-ui";
import { formatDateTime, isMissingTableError } from "@/lib/admin-format";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

const EVENT_FILTERS = [
  { value: "all", label: "All events" },
  { value: "user_joined", label: "New users" },
  { value: "signed_in", label: "Sign ins" },
  { value: "candidate_onboarded", label: "Candidate onboarding" },
  { value: "employer_onboarded", label: "Employer onboarding" },
  { value: "profile_updated", label: "Profile updates" },
  { value: "cv_uploaded", label: "CV uploads" },
  { value: "cv_saved", label: "AI CV saves" },
  { value: "company_created", label: "Companies created" },
  { value: "company_updated", label: "Companies updated" },
  { value: "job_posted", label: "Jobs posted" },
  { value: "job_updated", label: "Jobs updated" },
  { value: "job_status", label: "Job status" },
  { value: "job_deleted", label: "Jobs deleted" },
  { value: "application_submitted", label: "Applications" },
  { value: "application_status_changed", label: "Application status" },
  { value: "waitlist_signup", label: "Waitlist" },
  { value: "ai_tool_used", label: "AI tools" },
  { value: "admin_action", label: "Admin actions" },
] as const;

type ActivityEvent = {
  id: number;
  actor_email: string | null;
  actor_role: string | null;
  event_type: string;
  description: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

const EVENT_LABELS: Record<string, string> = Object.fromEntries(
  EVENT_FILTERS.filter((item) => item.value !== "all").map((item) => [item.value, item.label]),
);

function badgeClass(type: string): string {
  if (type.startsWith("ai_")) return "bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300";
  if (type.startsWith("application")) return "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300";
  if (type.startsWith("job")) return "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300";
  if (type.startsWith("waitlist") || type.startsWith("user") || type.includes("onboard")) {
    return "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300";
  }
  if (type.startsWith("admin")) return "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300";
  return "bg-muted text-muted-foreground";
}

function describeMetadata(metadata: Record<string, unknown> | null): string {
  if (!metadata || typeof metadata !== "object") return "";
  return Object.entries(metadata)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .slice(0, 3)
    .map(([key, value]) => `${key.replace(/_/g, " ")}: ${String(value)}`)
    .join(" · ");
}

export default async function AdminActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; page?: string }>;
}) {
  const { q = "", type = "all", page: pageStr = "1" } = await searchParams;
  const page = Math.max(1, parseInt(pageStr, 10) || 1);
  const offset = (page - 1) * PAGE_SIZE;
  const search = q.trim().replace(/[,.()%_]/g, " ").trim().slice(0, 120);
  const eventType = EVENT_FILTERS.some((item) => item.value === type) ? type : "all";

  const adminClient = await createAdminClient();
  const now = new Date();
  const since24 = new Date(now.getTime() - 86_400_000).toISOString();
  const since7 = new Date(now.getTime() - 7 * 86_400_000).toISOString();

  let query = adminClient
    .from("activity_events")
    .select("id, actor_email, actor_role, event_type, description, metadata, created_at", {
      count: "exact",
    })
    .order("created_at", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);

  if (eventType !== "all") {
    query = query.eq("event_type", eventType);
  }
  if (search) {
    query = query.or(`description.ilike.%${search}%,actor_email.ilike.%${search}%`);
  }

  const [listRes, totalRes, last24Res, last7Res] = await Promise.all([
    query,
    adminClient.from("activity_events").select("id", { count: "exact", head: true }),
    adminClient
      .from("activity_events")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since24),
    adminClient
      .from("activity_events")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since7),
  ]);

  const tableMissing = isMissingTableError(listRes.error);
  const events = (listRes.data ?? []) as ActivityEvent[];
  const count = listRes.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  const buildUrl = (opts: { p?: number; type?: string; search?: string }) => {
    const params = new URLSearchParams();
    const nextType = opts.type !== undefined ? opts.type : eventType;
    const nextSearch = opts.search !== undefined ? opts.search : search;
    if (nextType !== "all") params.set("type", nextType);
    if (nextSearch) params.set("q", nextSearch);
    const nextPage = opts.p ?? 1;
    if (nextPage > 1) params.set("page", String(nextPage));
    return `/admin/activity${params.toString() ? `?${params.toString()}` : ""}`;
  };

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="User activity"
        description="A chronological record of signups, job posts, applications, AI tool use, and admin actions."
        actions={
          <Link href="/admin/users" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Manage users
          </Link>
        }
      />

      {tableMissing ? (
        <AdminSetupNotice title="Activity table is not ready">
          Run <code className="font-mono">supabase/migrations/20261217_admin_analytics.sql</code> in
          the Supabase SQL Editor. The migration also backfills existing users, jobs, applications,
          companies, and waitlist signups.
        </AdminSetupNotice>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <AdminStatCard label="All events" value={totalRes.count ?? 0} hint="Recorded activity history" />
            <AdminStatCard label="Last 24 hours" value={last24Res.count ?? 0} hint="Events since yesterday" />
            <AdminStatCard label="Last 7 days" value={last7Res.count ?? 0} hint="Events this week" />
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {EVENT_FILTERS.map((item) => (
                <Link
                  key={item.value}
                  href={buildUrl({ type: item.value, p: 1 })}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                    eventType === item.value
                      ? "bg-foreground text-background"
                      : "bg-muted text-muted-foreground hover:bg-muted/70"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </div>

            <form method="GET" action="/admin/activity" className="flex flex-col gap-2 sm:flex-row">
              {eventType !== "all" ? <input type="hidden" name="type" value={eventType} /> : null}
              <input
                type="search"
                name="q"
                defaultValue={search}
                placeholder="Search description or email…"
                aria-label="Search activity"
                className="h-10 flex-1 rounded-lg border border-input bg-background px-3 text-sm shadow-sm outline-none focus:ring-2 focus:ring-ring"
              />
              <div className="flex gap-2">
                <button type="submit" className={buttonVariants({ variant: "secondary", size: "lg" })}>
                  Search
                </button>
                {search ? (
                  <Link
                    href={buildUrl({ search: "", p: 1 })}
                    className={buttonVariants({ variant: "ghost", size: "lg" })}
                  >
                    Clear
                  </Link>
                ) : null}
              </div>
            </form>
          </div>

          {events.length > 0 ? (
            <>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[860px] text-sm">
                  <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 text-left font-medium">When</th>
                      <th className="px-4 py-3 text-left font-medium">User</th>
                      <th className="px-4 py-3 text-left font-medium">Event</th>
                      <th className="px-4 py-3 text-left font-medium">Description</th>
                      <th className="px-4 py-3 text-left font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {events.map((event) => {
                      const details = describeMetadata(event.metadata);
                      return (
                        <tr key={event.id} className="align-top transition-colors hover:bg-muted/30">
                          <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                            {formatDateTime(event.created_at)}
                          </td>
                          <td className="px-4 py-3">
                            <p className="max-w-[220px] break-all font-medium">
                              {event.actor_email || "Anonymous"}
                            </p>
                            {event.actor_role ? (
                              <p className="text-xs text-muted-foreground">{event.actor_role}</p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${badgeClass(event.event_type)}`}>
                              {EVENT_LABELS[event.event_type] ?? event.event_type.replace(/_/g, " ")}
                            </span>
                          </td>
                          <td className="max-w-[340px] px-4 py-3">{event.description}</td>
                          <td className="max-w-[260px] px-4 py-3 text-xs text-muted-foreground">
                            {details || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, count)} of {count}
                </p>
                {totalPages > 1 ? (
                  <div className="flex items-center gap-2">
                    {page > 1 ? (
                      <Link href={buildUrl({ p: page - 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
                        ← Previous
                      </Link>
                    ) : null}
                    <span className="text-sm text-muted-foreground">
                      Page {page} / {totalPages}
                    </span>
                    {page < totalPages ? (
                      <Link href={buildUrl({ p: page + 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
                        Next →
                      </Link>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <AdminEmptyState
              title="No activity found"
              description={
                search || eventType !== "all"
                  ? "Try another search or event filter."
                  : "Activity will appear here as users sign in, post jobs, apply, and use AI tools."
              }
            />
          )}
        </>
      )}
    </div>
  );
}
