import Link from "next/link";
import { createAdminClient } from "@/utils/supabase/admin";
import { buttonVariants } from "@/components/ui/button";
import { AdminPageHeader, AdminPanel, AdminSetupNotice, AdminStatCard } from "@/components/admin/admin-ui";
import { aiToolLabel } from "@/lib/admin-events";
import {
  countByDay,
  formatDateTime,
  formatDuration,
  formatPercent,
  isMissingTableError,
} from "@/lib/admin-format";

export const dynamic = "force-dynamic";

type AiRow = { tool: string; status: string; duration_ms: number; created_at: string };
type ActivityRow = {
  id: number;
  actor_email: string | null;
  actor_role: string | null;
  event_type: string;
  description: string;
  created_at: string;
};
type EventRow = { event_type: string; created_at: string };

const EVENT_LABELS: Record<string, string> = {
  user_joined: "New user",
  signed_in: "Sign in",
  candidate_onboarded: "Candidate onboarded",
  employer_onboarded: "Employer onboarded",
  profile_updated: "Profile update",
  cv_uploaded: "CV upload",
  cv_saved: "AI CV saved",
  company_created: "Company created",
  company_updated: "Company updated",
  job_posted: "Job posted",
  job_updated: "Job updated",
  job_status: "Job status",
  job_deleted: "Job deleted",
  application_submitted: "Application",
  application_status_changed: "Application status",
  waitlist_signup: "Waitlist",
  ai_tool_used: "AI tool",
  admin_action: "Admin action",
};

function eventLabel(type: string): string {
  return EVENT_LABELS[type] ?? type.replace(/_/g, " ");
}

export default async function AdminDashboard() {
  const adminClient = await createAdminClient();
  const now = new Date();
  const since7 = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const since30 = new Date(now.getTime() - 30 * 86_400_000).toISOString();

  const [
    userCountRes,
    candidateCountRes,
    employerCountRes,
    waitlistCountRes,
    waitlist7Res,
    waitlistRecentRes,
    jobCountRes,
    publishedJobCountRes,
    appCountRes,
    companyCountRes,
    aiCountRes,
    aiRowsRes,
    activityRowsRes,
    events7Res,
  ] = await Promise.all([
    adminClient.from("users").select("id", { count: "exact", head: true }),
    adminClient.from("users").select("id", { count: "exact", head: true }).eq("role", "candidate"),
    adminClient.from("users").select("id", { count: "exact", head: true }).eq("role", "employer"),
    adminClient.from("waitlist_signups").select("id", { count: "exact", head: true }),
    adminClient
      .from("waitlist_signups")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since7),
    adminClient
      .from("waitlist_signups")
      .select("email, created_at")
      .order("created_at", { ascending: false })
      .limit(5),
    adminClient.from("jobs").select("id", { count: "exact", head: true }),
    adminClient
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .in("status", ["published", "active"]),
    adminClient.from("applications").select("id", { count: "exact", head: true }),
    adminClient.from("companies").select("id", { count: "exact", head: true }),
    adminClient
      .from("ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since30),
    adminClient
      .from("ai_usage_logs")
      .select("tool, status, duration_ms, created_at")
      .gte("created_at", since30)
      .limit(5000),
    adminClient
      .from("activity_events")
      .select("id, actor_email, actor_role, event_type, description, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    adminClient
      .from("activity_events")
      .select("event_type, created_at")
      .gte("created_at", since7)
      .limit(5000),
  ]);

  const waitlistReady = !isMissingTableError(waitlistCountRes.error);
  const analyticsMissing =
    isMissingTableError(activityRowsRes.error) || isMissingTableError(aiCountRes.error);

  const aiRows = (aiRowsRes.data ?? []) as AiRow[];
  const aiTotal = aiCountRes.count ?? aiRows.length;
  const aiSuccess = aiRows.filter((r) => r.status === "success").length;
  const aiErrors = aiRows.filter((r) => r.status === "error").length;
  const aiAvg =
    aiRows.length > 0
      ? aiRows.reduce((sum, r) => sum + (r.duration_ms ?? 0), 0) / aiRows.length
      : 0;

  const events7 = (events7Res.data ?? []) as EventRow[];
  const daily = countByDay(events7, 7, now);
  const dailyMax = Math.max(1, ...daily.map((d) => d.count));

  const eventCounts = new Map<string, number>();
  for (const row of events7) {
    eventCounts.set(row.event_type, (eventCounts.get(row.event_type) ?? 0) + 1);
  }
  const topEvents = [...eventCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

  const toolCounts = new Map<string, number>();
  for (const row of aiRows) {
    toolCounts.set(row.tool, (toolCounts.get(row.tool) ?? 0) + 1);
  }
  const topTools = [...toolCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  const latestActivity = (activityRowsRes.data ?? []) as ActivityRow[];
  const latestWaitlist = (waitlistRecentRes.data ?? []) as { email: string; created_at: string }[];

  const waitlist7 = waitlist7Res.count ?? 0;
  const userCount = userCountRes.count ?? 0;
  const candidateCount = candidateCountRes.count ?? 0;
  const employerCount = employerCountRes.count ?? 0;

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="Admin overview"
        description="Platform activity, waitlist growth, and AI tool performance in one place."
        actions={
          <Link href="/admin/activity" className={buttonVariants({ variant: "default", size: "sm" })}>
            Open activity feed
          </Link>
        }
      />

      {analyticsMissing ? (
        <AdminSetupNotice title="Admin analytics tables are not ready">
          Run <code className="font-mono">supabase/migrations/20261217_admin_analytics.sql</code> in
          the Supabase SQL Editor to create the activity and AI usage tables. New events will start
          recording after the migration.
        </AdminSetupNotice>
      ) : null}

      {!waitlistReady ? (
        <AdminSetupNotice title="Waitlist table is not ready">
          Run the waitlist migrations in order, starting with{" "}
          <code className="font-mono">20261207_waitlist_signups.sql</code>, then reload this page.
        </AdminSetupNotice>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStatCard
          label="Total users"
          value={userCount}
          hint={`${candidateCount} candidates · ${employerCount} employers`}
          href="/admin/users"
        />
        <AdminStatCard
          label="Waitlist emails"
          value={waitlistReady ? (waitlistCountRes.count ?? 0) : "—"}
          hint={waitlistReady ? `+${waitlist7} in the last 7 days` : "Waiting for table setup"}
          href="/admin/waitlist"
        />
        <AdminStatCard
          label="AI calls · 30 days"
          value={isMissingTableError(aiCountRes.error) ? "—" : aiTotal}
          hint={
            isMissingTableError(aiCountRes.error)
              ? "Waiting for table setup"
              : `${formatPercent(aiSuccess, aiSuccess + aiErrors)} success · ${formatDuration(aiAvg)} avg`
          }
          href="/admin/ai"
        />
        <AdminStatCard
          label="Applications"
          value={appCountRes.count ?? 0}
          hint={`${jobCountRes.count ?? 0} jobs · ${publishedJobCountRes.count ?? 0} published · ${companyCountRes.count ?? 0} companies`}
          href="/admin/jobs"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <AdminPanel
          title="Activity · last 7 days"
          description="All recorded platform events per UTC day."
          action={
            <Link href="/admin/activity" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              View all
            </Link>
          }
        >
          {events7.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No activity recorded in the last 7 days yet.
            </p>
          ) : (
            <div className="space-y-5">
              <div className="flex h-36 items-end gap-2" role="img" aria-label="Daily activity for the last 7 days">
                {daily.map((day) => (
                  <div key={day.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                    <span className="text-[11px] tabular-nums text-muted-foreground">{day.count}</span>
                    <div className="flex w-full items-end justify-center" style={{ height: "100%" }}>
                      <div
                        className="w-full max-w-10 rounded-t-md bg-primary/80 transition-colors hover:bg-primary"
                        style={{ height: `${Math.max(4, Math.round((day.count / dailyMax) * 100))}%` }}
                        title={`${day.label}: ${day.count} events`}
                      />
                    </div>
                    <span className="text-[11px] text-muted-foreground">{day.label}</span>
                  </div>
                ))}
              </div>
              {topEvents.length > 0 ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {topEvents.map(([type, count]) => (
                    <div
                      key={type}
                      className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
                    >
                      <span className="capitalize text-muted-foreground">{eventLabel(type)}</span>
                      <span className="font-semibold tabular-nums">{count}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </AdminPanel>

        <AdminPanel
          title="AI performance · 30 days"
          description="Success rate, latency, and the most used tools."
          action={
            <Link href="/admin/ai" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Full report
            </Link>
          }
        >
          {isMissingTableError(aiCountRes.error) ? (
            <p className="text-sm text-muted-foreground">AI analytics is not set up yet.</p>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Calls</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">{aiTotal}</p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Success</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">
                    {formatPercent(aiSuccess, aiSuccess + aiErrors)}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Avg response</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums">{formatDuration(aiAvg)}</p>
                </div>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{ width: `${aiSuccess + aiErrors > 0 ? (aiSuccess / (aiSuccess + aiErrors)) * 100 : 0}%` }}
                />
              </div>
              {topTools.length > 0 ? (
                <div className="space-y-2">
                  {topTools.map(([tool, count]) => (
                    <div key={tool} className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">{aiToolLabel(tool)}</span>
                      <span className="font-semibold tabular-nums">{count}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No AI calls recorded in the last 30 days.</p>
              )}
            </div>
          )}
        </AdminPanel>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <AdminPanel
          className="lg:col-span-2"
          title="Latest activity"
          description="The newest user and admin events across the platform."
          action={
            <Link href="/admin/activity" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              View all
            </Link>
          }
        >
          {latestActivity.length > 0 ? (
            <div className="divide-y divide-border">
              {latestActivity.map((event) => (
                <div key={event.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{event.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {event.actor_email || "Anonymous"}
                      {event.actor_role ? ` · ${event.actor_role}` : ""} · {eventLabel(event.event_type)}
                    </p>
                  </div>
                  <p className="shrink-0 text-xs text-muted-foreground">{formatDateTime(event.created_at)}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No activity has been recorded yet.</p>
          )}
        </AdminPanel>

        <AdminPanel
          title="Newest waitlist emails"
          description="Latest jobseeker signups from /waitlist."
          action={
            <Link href="/admin/waitlist" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              View all
            </Link>
          }
        >
          {latestWaitlist.length > 0 ? (
            <div className="divide-y divide-border">
              {latestWaitlist.map((row) => (
                <div key={row.email} className="py-3 first:pt-0 last:pb-0">
                  <p className="break-all text-sm font-medium">{row.email}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(row.created_at)}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {waitlistReady ? "No waitlist signups yet." : "Waitlist table is not set up yet."}
            </p>
          )}
        </AdminPanel>
      </div>
    </div>
  );
}
