import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/utils/supabase/admin";
import { buttonVariants } from "@/components/ui/button";
import {
  AdminPageHeader,
  AdminPanel,
  AdminSetupNotice,
  AdminStatCard,
} from "@/components/admin/admin-ui";
import { aiToolLabel } from "@/lib/admin-events";
import {
  formatDate,
  formatDateTime,
  formatDuration,
  formatPercent,
  isMissingTableError,
} from "@/lib/admin-format";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ROLE_BADGE: Record<string, string> = {
  admin: "bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300",
  employer: "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300",
  candidate: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  suspended: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
};

const APPLICATION_STATUS_BADGE: Record<string, string> = {
  pending: "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300",
  reviewed: "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300",
  interviewing: "bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300",
  accepted: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
  rejected: "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300",
};

const JOB_STATUS_BADGE: Record<string, string> = {
  published: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
  active: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
  draft: "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300",
  closed: "bg-muted text-muted-foreground",
};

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

type UserDetail = {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  role: string | null;
  bio: string | null;
  title: string | null;
  skills: string[] | null;
  resume_url: string | null;
  rating_avg: number | null;
  rating_count: number | null;
  jobs_completed: number | null;
  created_at: string;
  updated_at: string | null;
};

type CompanyRow = {
  id: string;
  name: string;
  website: string | null;
  description: string | null;
  industry: string | null;
  team_size: string | null;
  verification_status: string | null;
};

type CompanyRef = { name?: string | null };
type JobRef = {
  title?: string | null;
  location?: string | null;
  type?: string | null;
  job_type?: string | null;
  companies?: CompanyRef | CompanyRef[] | null;
};

type ApplicationRow = {
  id: string;
  status: string | null;
  created_at: string;
  job: JobRef | JobRef[] | null;
};

type JobRow = {
  id: string;
  title: string;
  status: string | null;
  location: string | null;
  type: string | null;
  job_type: string | null;
  created_at: string;
};

type AiRow = {
  id: number;
  tool: string;
  status: "success" | "error";
  duration_ms: number;
  error_message: string | null;
  created_at: string;
};

type ActivityEvent = {
  id: number;
  event_type: string;
  description: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function displayName(user: UserDetail): string {
  const name = `${user.first_name ?? ""} ${user.last_name ?? ""}`.trim();
  return name || user.email || "Unnamed user";
}

function initialsFor(user: UserDetail): string {
  const parts = [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
  const source = parts || user.email || "U";
  return source
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function safeWebsite(website: string): string {
  return /^https?:\/\//i.test(website) ? website : `https://${website}`;
}

function eventBadgeClass(type: string): string {
  if (type.startsWith("ai_")) return "bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300";
  if (type.startsWith("application")) return "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300";
  if (type.startsWith("job")) return "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300";
  if (type.startsWith("waitlist") || type.startsWith("user") || type.includes("onboard")) {
    return "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300";
  }
  if (type.startsWith("admin")) return "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300";
  return "bg-muted text-muted-foreground";
}

function metadataText(value: unknown): string {
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.length > 80 ? `${text.slice(0, 77)}…` : text;
}

function describeMetadata(metadata: Record<string, unknown> | null): string {
  if (!metadata || typeof metadata !== "object") return "";
  return Object.entries(metadata)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .slice(0, 3)
    .map(([key, value]) => `${key.replace(/_/g, " ")}: ${metadataText(value)}`)
    .join(" · ");
}

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();

  const adminClient = await createAdminClient();

  const { data: userData, error: userError } = await adminClient
    .from("users")
    .select(
      "id, email, first_name, last_name, role, bio, title, skills, resume_url, rating_avg, rating_count, jobs_completed, created_at, updated_at",
    )
    .eq("id", id)
    .maybeSingle();

  if (userError) {
    return (
      <div className="space-y-8">
        <AdminPageHeader
          title="User details"
          actions={
            <Link href="/admin/users" className={buttonVariants({ variant: "outline", size: "sm" })}>
              ← Back to users
            </Link>
          }
        />
        <AdminSetupNotice title="Could not load this user">
          Check the Supabase server connection and refresh the page.
        </AdminSetupNotice>
      </div>
    );
  }

  const user = userData as UserDetail | null;
  if (!user) notFound();

  const email = (user.email ?? "").trim().toLowerCase();

  const { data: companyData } = await adminClient
    .from("companies")
    .select("id, name, website, description, industry, team_size, verification_status")
    .eq("created_by", id)
    .maybeSingle();
  const company = companyData as CompanyRow | null;

  const jobsQuery = company?.id
    ? adminClient
        .from("jobs")
        .select("id, title, status, location, type, job_type, created_at", { count: "exact" })
        .or(`employer_id.eq.${id},company_id.eq.${company.id}`)
        .order("created_at", { ascending: false })
        .limit(50)
    : adminClient
        .from("jobs")
        .select("id, title, status, location, type, job_type, created_at", { count: "exact" })
        .eq("employer_id", id)
        .order("created_at", { ascending: false })
        .limit(50);

  const activityQuery = adminClient
    .from("activity_events")
    .select("id, event_type, description, metadata, created_at", { count: "exact" })
    .or(
      `actor_user_id.eq.${id}${email ? `,actor_email.eq.${JSON.stringify(email)}` : ""}`,
    )
    .order("created_at", { ascending: false })
    .limit(100);

  const [
    applicationsRes,
    jobsRes,
    aiTotalRes,
    aiSuccessRes,
    aiErrorRes,
    aiRowsRes,
    activityRes,
  ] = await Promise.all([
    adminClient
      .from("applications")
      .select(
        "id, status, created_at, job:jobs(title, location, type, job_type, companies(name))",
        { count: "exact" },
      )
      .eq("candidate_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
    jobsQuery,
    adminClient
      .from("ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", id),
    adminClient
      .from("ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", id)
      .eq("status", "success"),
    adminClient
      .from("ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", id)
      .eq("status", "error"),
    adminClient
      .from("ai_usage_logs")
      .select("id, tool, status, duration_ms, error_message, created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(500),
    activityQuery,
  ]);

  const applications = (applicationsRes.data ?? []) as unknown as ApplicationRow[];
  const jobs = (jobsRes.data ?? []) as JobRow[];
  const aiRows = (aiRowsRes.data ?? []) as AiRow[];
  const activity = (activityRes.data ?? []) as ActivityEvent[];

  const aiError = aiTotalRes.error || aiRowsRes.error;
  const aiMissing = isMissingTableError(aiTotalRes.error) || isMissingTableError(aiRowsRes.error);
  const aiUnavailable = Boolean(aiError);
  const activityError = activityRes.error;
  const activityMissing = isMissingTableError(activityError);
  const activityUnavailable = Boolean(activityError);
  const applicationsFailed = Boolean(applicationsRes.error);
  const jobsFailed = Boolean(jobsRes.error);

  const aiTotal = aiUnavailable ? 0 : (aiTotalRes.count ?? aiRows.length);
  const aiSuccess = aiUnavailable
    ? 0
    : (aiSuccessRes.count ?? aiRows.filter((row) => row.status === "success").length);
  const aiErrors = aiUnavailable
    ? 0
    : (aiErrorRes.count ?? aiRows.filter((row) => row.status === "error").length);
  const aiAvgMs =
    aiRows.length > 0
      ? aiRows.reduce((sum, row) => sum + (row.duration_ms ?? 0), 0) / aiRows.length
      : 0;

  const applicationsCount = applicationsFailed ? 0 : (applicationsRes.count ?? applications.length);
  const jobsCount = jobsFailed ? 0 : (jobsRes.count ?? jobs.length);
  const activityCount = activityUnavailable ? 0 : (activityRes.count ?? activity.length);

  const name = displayName(user);
  const role = user.role || "unknown";
  const skills = Array.isArray(user.skills) ? user.skills.filter(Boolean) : [];

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title={name}
        description={`${user.email || "No email"} · ${role} · joined ${formatDate(user.created_at)}`}
        actions={
          <Link
            href="/admin/users"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            ← Back to users
          </Link>
        }
      />

      {aiMissing || activityMissing ? (
        <AdminSetupNotice title="Some user analytics are not ready">
          Run{" "}
          <code className="font-mono">supabase/migrations/20261217_admin_analytics.sql</code> in
          the Supabase SQL Editor to enable the AI usage and activity sections for this user.
        </AdminSetupNotice>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <AdminPanel
          className="lg:col-span-2"
          title="Profile"
          description="Public profile information shown to employers and candidates."
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div
              aria-hidden
              className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-semibold text-primary"
            >
              {initialsFor(user) || "U"}
            </div>
            <div className="min-w-0 flex-1 space-y-4">
              <div>
                <p className="text-lg font-semibold">{name}</p>
                <p className="text-sm text-muted-foreground">{user.title || "No professional title"}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Bio
                </p>
                <p className="mt-1 whitespace-pre-line text-sm leading-6">
                  {user.bio?.trim() || "No bio added yet."}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Skills
                </p>
                {skills.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {skills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">No skills added yet.</p>
                )}
              </div>
            </div>
          </div>
        </AdminPanel>

        <div className="space-y-6">
          <AdminPanel title="Account" description="Identity and account metadata.">
            <dl className="space-y-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">Role</dt>
                <dd>
                  <span
                    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      ROLE_BADGE[role] ?? "bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-200"
                    }`}
                  >
                    {role}
                  </span>
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">Email</dt>
                <dd className="break-all text-right font-medium">{user.email || "—"}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">User ID</dt>
                <dd className="break-all text-right font-mono text-xs">{user.id}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">Joined</dt>
                <dd className="text-right">{formatDateTime(user.created_at)}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">Last updated</dt>
                <dd className="text-right">{formatDateTime(user.updated_at)}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">CV on file</dt>
                <dd className="text-right">{user.resume_url ? "Yes" : "No"}</dd>
              </div>
              {typeof user.rating_avg === "number" ? (
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-muted-foreground">Rating</dt>
                  <dd className="text-right">
                    {user.rating_avg.toFixed(1)} ({user.rating_count ?? 0} reviews)
                  </dd>
                </div>
              ) : null}
              {typeof user.jobs_completed === "number" && user.jobs_completed > 0 ? (
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-muted-foreground">Jobs completed</dt>
                  <dd className="text-right">{user.jobs_completed}</dd>
                </div>
              ) : null}
            </dl>
          </AdminPanel>

          {company ? (
            <AdminPanel title="Company profile" description="Company owned by this user.">
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Name</dt>
                  <dd className="font-medium">{company.name}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Status</dt>
                  <dd>
                    <span className="inline-flex rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium capitalize">
                      {company.verification_status || "unverified"}
                    </span>
                  </dd>
                </div>
                {company.industry ? (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">Industry</dt>
                    <dd className="text-right">{company.industry}</dd>
                  </div>
                ) : null}
                {company.team_size ? (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted-foreground">Team size</dt>
                    <dd className="text-right">{company.team_size}</dd>
                  </div>
                ) : null}
                {company.website ? (
                  <div>
                    <dt className="text-xs text-muted-foreground">Website</dt>
                    <dd className="break-all">
                      <a
                        href={safeWebsite(company.website)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline"
                      >
                        {company.website}
                      </a>
                    </dd>
                  </div>
                ) : null}
                {company.description ? (
                  <div>
                    <dt className="text-xs text-muted-foreground">Description</dt>
                    <dd className="mt-1 whitespace-pre-line text-sm leading-6">{company.description}</dd>
                  </div>
                ) : null}
              </dl>
            </AdminPanel>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStatCard
          label="Applications sent"
          value={applicationsFailed ? "—" : applicationsCount}
          hint={applicationsFailed ? "Could not load applications" : "Jobs this user applied to"}
        />
        <AdminStatCard
          label="Jobs posted"
          value={jobsFailed ? "—" : jobsCount}
          hint={jobsFailed ? "Could not load jobs" : "Jobs owned by this user or company"}
        />
        <AdminStatCard
          label="AI calls"
          value={aiUnavailable ? "—" : aiTotal}
          hint={
            aiUnavailable
              ? aiMissing
                ? "Waiting for analytics table"
                : "Could not load AI usage"
              : aiTotal === 0
                ? "No AI calls yet"
                : `${formatPercent(aiSuccess, aiSuccess + aiErrors)} success · ${formatDuration(aiAvgMs)} avg`
          }
        />
        <AdminStatCard
          label="Activity events"
          value={activityUnavailable ? "—" : activityCount}
          hint={
            activityUnavailable
              ? activityMissing
                ? "Waiting for analytics table"
                : "Could not load activity"
              : "Recorded actions in the activity log"
          }
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <AdminPanel
          title="Applications"
          description="Applications this user sent as a candidate."
        >
          {applicationsFailed ? (
            <p className="text-sm text-muted-foreground">
              Could not load applications. Check the Supabase server connection.
            </p>
          ) : applications.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="pb-2 text-left font-medium">Job</th>
                    <th className="pb-2 text-left font-medium">Company</th>
                    <th className="pb-2 text-left font-medium">Status</th>
                    <th className="pb-2 text-left font-medium">Applied</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {applications.map((application) => {
                    const job = one(application.job);
                    const companyRef = one(job?.companies);
                    const status = application.status || "pending";
                    return (
                      <tr key={application.id} className="align-top">
                        <td className="py-3 pr-3">
                          <p className="font-medium">{job?.title || "Removed job"}</p>
                          <p className="text-xs text-muted-foreground">
                            {[job?.location, job?.type || job?.job_type].filter(Boolean).join(" · ") || "—"}
                          </p>
                        </td>
                        <td className="py-3 pr-3 text-muted-foreground">
                          {companyRef?.name || "—"}
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                              APPLICATION_STATUS_BADGE[status] ?? "bg-muted text-muted-foreground"
                            }`}
                          >
                            {status}
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-3 text-muted-foreground">
                          {formatDateTime(application.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">This user has not applied to any jobs.</p>
          )}
        </AdminPanel>

        <AdminPanel
          title="Jobs"
          description="Jobs posted by this user or their company."
        >
          {jobsFailed ? (
            <p className="text-sm text-muted-foreground">
              Could not load jobs. Check the Supabase server connection.
            </p>
          ) : jobs.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="pb-2 text-left font-medium">Job</th>
                    <th className="pb-2 text-left font-medium">Status</th>
                    <th className="pb-2 text-left font-medium">Location / type</th>
                    <th className="pb-2 text-left font-medium">Posted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {jobs.map((job) => {
                    const status = job.status || "unknown";
                    return (
                      <tr key={job.id} className="align-top">
                        <td className="py-3 pr-3 font-medium">{job.title}</td>
                        <td className="py-3 pr-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                              JOB_STATUS_BADGE[status] ?? "bg-muted text-muted-foreground"
                            }`}
                          >
                            {status}
                          </span>
                        </td>
                        <td className="py-3 pr-3 text-muted-foreground">
                          {[job.location, job.type || job.job_type].filter(Boolean).join(" · ") || "—"}
                        </td>
                        <td className="whitespace-nowrap py-3 text-muted-foreground">
                          {formatDateTime(job.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">This user has not posted any jobs.</p>
          )}
        </AdminPanel>
      </div>

      <AdminPanel
        title="AI usage"
        description="AI tool calls made by this user and how they performed."
      >
        {aiUnavailable ? (
          <p className="text-sm text-muted-foreground">
            {aiMissing
              ? "AI usage logging is not set up yet. Run the admin analytics migration to enable it."
              : "Could not load AI usage. Check the Supabase server connection and service role key."}
          </p>
        ) : aiRows.length > 0 ? (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Success rate</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">
                  {formatPercent(aiSuccess, aiSuccess + aiErrors)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {aiSuccess} succeeded · {aiErrors} failed
                </p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">Avg response (latest calls)</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">{formatDuration(aiAvgMs)}</p>
                <p className="text-xs text-muted-foreground">
                  Based on latest {aiRows.length.toLocaleString()} call{aiRows.length === 1 ? "" : "s"}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead className="text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="pb-2 text-left font-medium">When</th>
                    <th className="pb-2 text-left font-medium">Tool</th>
                    <th className="pb-2 text-left font-medium">Status</th>
                    <th className="pb-2 text-right font-medium">Duration</th>
                    <th className="pb-2 text-left font-medium">Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {aiRows.slice(0, 30).map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="whitespace-nowrap py-3 pr-3 text-muted-foreground">
                        {formatDateTime(row.created_at)}
                      </td>
                      <td className="py-3 pr-3 font-medium">{aiToolLabel(row.tool)}</td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            row.status === "success"
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                              : "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-3 pr-3 text-right tabular-nums">
                        {formatDuration(row.duration_ms)}
                      </td>
                      <td className="max-w-[260px] py-3 text-xs text-rose-700 dark:text-rose-300">
                        {row.error_message || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {aiRows.length > 30 ? (
              <p className="text-xs text-muted-foreground">Showing the latest 30 AI calls.</p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">This user has not used any AI tools yet.</p>
        )}
      </AdminPanel>

      <AdminPanel
        title="Activity timeline"
        description="Newest recorded events for this user."
      >
        {activityUnavailable ? (
          <p className="text-sm text-muted-foreground">
            {activityMissing
              ? "Activity logging is not set up yet. Run the admin analytics migration to enable it."
              : "Could not load activity. Check the Supabase server connection and service role key."}
          </p>
        ) : activity.length > 0 ? (
          <ol className="relative space-y-0 border-l border-border pl-5">
            {activity.map((event) => {
              const details = describeMetadata(event.metadata);
              return (
                <li key={event.id} className="relative pb-5 last:pb-0">
                  <span
                    aria-hidden
                    className="absolute -left-[25px] top-1.5 size-2.5 rounded-full bg-primary ring-4 ring-background"
                  />
                  <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${eventBadgeClass(event.event_type)}`}
                        >
                          {EVENT_LABELS[event.event_type] ?? event.event_type.replace(/_/g, " ")}
                        </span>
                        <p className="text-sm font-medium">{event.description}</p>
                      </div>
                      {details ? (
                        <p className="mt-1 text-xs text-muted-foreground">{details}</p>
                      ) : null}
                    </div>
                    <p className="shrink-0 text-xs text-muted-foreground">
                      {formatDateTime(event.created_at)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">
            No activity recorded for this user yet.
          </p>
        )}
      </AdminPanel>
    </div>
  );
}
