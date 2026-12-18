import Link from "next/link";
import { createAdminClient } from "@/utils/supabase/admin";
import { buttonVariants } from "@/components/ui/button";
import {
  AdminEmptyState,
  AdminPageHeader,
  AdminPanel,
  AdminSetupNotice,
  AdminStatCard,
} from "@/components/admin/admin-ui";
import { aiToolLabel } from "@/lib/admin-events";
import {
  formatDateTime,
  formatDuration,
  formatPercent,
  isMissingTableError,
  recentUtcDays,
  utcDayKey,
} from "@/lib/admin-format";

export const dynamic = "force-dynamic";

const RANGE_OPTIONS = [7, 30, 90] as const;

type AiLogRow = {
  id: number;
  user_id: string | null;
  user_email: string | null;
  user_role: string | null;
  tool: string;
  model: string | null;
  status: "success" | "error";
  duration_ms: number;
  error_message: string | null;
  created_at: string;
};

type ToolStats = {
  tool: string;
  calls: number;
  errors: number;
  totalMs: number;
};

type UserStats = {
  key: string;
  email: string;
  role: string;
  calls: number;
  errors: number;
  lastAt: string;
};

export default async function AdminAiPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const { range: rangeParam = "30" } = await searchParams;
  const range = RANGE_OPTIONS.includes(Number(rangeParam) as (typeof RANGE_OPTIONS)[number])
    ? Number(rangeParam)
    : 30;

  const now = new Date();
  const startDay = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (range - 1) * 86_400_000,
  );
  const since = startDay.toISOString();

  const adminClient = await createAdminClient();
  const [countRes, rowsRes, errorsRes] = await Promise.all([
    adminClient
      .from("ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since),
    adminClient
      .from("ai_usage_logs")
      .select("id, user_id, user_email, user_role, tool, model, status, duration_ms, error_message, created_at")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(5000),
    adminClient
      .from("ai_usage_logs")
      .select("id, user_email, tool, error_message, created_at")
      .eq("status", "error")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(15),
  ]);

  const tableMissing = isMissingTableError(countRes.error) || isMissingTableError(rowsRes.error);

  if (tableMissing) {
    return (
      <div className="space-y-8">
        <AdminPageHeader
          title="AI performance"
          description="Latency, errors, and adoption for every AI tool."
        />
        <AdminSetupNotice title="AI analytics table is not ready">
          Run <code className="font-mono">supabase/migrations/20261217_admin_analytics.sql</code> in
          the Supabase SQL editor. After that, each AI tool call records its status, duration, and
          user.
        </AdminSetupNotice>
      </div>
    );
  }

  const rows = (rowsRes.data ?? []) as AiLogRow[];
  const reportedErrors = (errorsRes.data ?? []) as Pick<
    AiLogRow,
    "id" | "user_email" | "tool" | "error_message" | "created_at"
  >[];

  const reportsCapped = (countRes.count ?? 0) > rows.length;
  const total = countRes.count ?? rows.length;
  const successCount = rows.filter((r) => r.status === "success").length;
  const errorCount = rows.filter((r) => r.status === "error").length;
  const avgMs =
    rows.length > 0 ? rows.reduce((sum, r) => sum + (r.duration_ms ?? 0), 0) / rows.length : 0;
  const sortedDurations = rows.map((r) => r.duration_ms ?? 0).sort((a, b) => a - b);
  const p95Ms =
    sortedDurations.length > 0
      ? sortedDurations[Math.min(sortedDurations.length - 1, Math.floor(sortedDurations.length * 0.95))]
      : 0;

  const tools = new Map<string, ToolStats>();
  const users = new Map<string, UserStats>();
  const dailyMap = new Map(
    recentUtcDays(range, now).map((day) => [day.key, { ...day, success: 0, error: 0 }]),
  );

  for (const row of rows) {
    const tool = tools.get(row.tool) ?? { tool: row.tool, calls: 0, errors: 0, totalMs: 0 };
    tool.calls += 1;
    if (row.status === "error") tool.errors += 1;
    tool.totalMs += row.duration_ms ?? 0;
    tools.set(row.tool, tool);

    const userKey = row.user_id || row.user_email || "unknown";
    const user = users.get(userKey) ?? {
      key: userKey,
      email: row.user_email || "Unknown user",
      role: row.user_role || "unknown",
      calls: 0,
      errors: 0,
      lastAt: row.created_at,
    };
    user.calls += 1;
    if (row.status === "error") user.errors += 1;
    if (new Date(row.created_at).getTime() > new Date(user.lastAt).getTime()) {
      user.lastAt = row.created_at;
    }
    users.set(userKey, user);

    const dayKey = utcDayKey(new Date(row.created_at));
    const day = dailyMap.get(dayKey);
    if (day) {
      if (row.status === "error") day.error += 1;
      else day.success += 1;
    }
  }

  const toolRows = [...tools.values()].sort((a, b) => b.calls - a.calls);
  const userRows = [...users.values()].sort((a, b) => b.calls - a.calls).slice(0, 10);
  const daily = [...dailyMap.values()];
  const dailyMax = Math.max(1, ...daily.map((d) => d.success + d.error));
  const labelEvery = Math.max(1, Math.ceil(range / 7));

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="AI performance"
        description="Usage, latency, success rate, and errors for every AI tool."
        actions={
          <div className="flex items-center gap-1 rounded-lg border border-border p-1">
            {RANGE_OPTIONS.map((option) => (
              <Link
                key={option}
                href={`/admin/ai?range=${option}`}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  range === option
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {option} days
              </Link>
            ))}
          </div>
        }
      />

      {reportsCapped ? (
        <p className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
          Summary cards use the exact call count. Tool, user, and latency breakdowns use the latest{" "}
          {rows.length.toLocaleString()} calls in this period.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <AdminStatCard label={`AI calls · ${range} days`} value={total} hint="All AI tool requests" />
        <AdminStatCard
          label="Success rate"
          value={formatPercent(successCount, successCount + errorCount)}
          hint={`${successCount} succeeded · ${errorCount} failed`}
        />
        <AdminStatCard label="Average response" value={formatDuration(avgMs)} hint="Mean request duration" />
        <AdminStatCard label="95th percentile" value={formatDuration(p95Ms)} hint="95% of calls finish faster" />
        <AdminStatCard
          label="Active users"
          value={users.size}
          hint={rowsRes.data ? "Users who called an AI tool" : "—"}
        />
      </div>

      <AdminPanel
        title="Daily AI calls"
        description={`Success and error volume per UTC day over the last ${range} days.`}
      >
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No AI calls recorded in this period.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex h-36 items-end gap-[3px]" role="img" aria-label="Daily AI call volume">
              {daily.map((day, index) => {
                const totalDay = day.success + day.error;
                const heightPct = totalDay > 0 ? Math.max(3, Math.round((totalDay / dailyMax) * 100)) : 0;
                return (
                  <div key={day.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                    <div className="flex w-full items-end justify-center" style={{ height: "100%" }}>
                      <div
                        className="flex w-full max-w-5 flex-col-reverse overflow-hidden rounded-t-sm"
                        style={{ height: `${heightPct}%` }}
                        title={`${day.label}: ${day.success} success, ${day.error} errors`}
                      >
                        <div
                          className="w-full bg-primary/80"
                          style={{ height: `${totalDay > 0 ? (day.success / totalDay) * 100 : 0}%` }}
                        />
                        <div
                          className="w-full bg-rose-500"
                          style={{ height: `${totalDay > 0 ? (day.error / totalDay) * 100 : 0}%` }}
                        />
                      </div>
                    </div>
                    {index % labelEvery === 0 || index === daily.length - 1 ? (
                      <span className="hidden whitespace-nowrap text-[10px] text-muted-foreground sm:block">
                        {day.label}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-primary/80" /> Success
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-rose-500" /> Error
              </span>
            </div>
          </div>
        )}
      </AdminPanel>

      <div className="grid gap-6 xl:grid-cols-3">
        <AdminPanel
          className="xl:col-span-2"
          title="Performance by tool"
          description="Calls, success rate, and average response time per AI feature."
        >
          {toolRows.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="pb-2 text-left font-medium">Tool</th>
                    <th className="pb-2 text-right font-medium">Calls</th>
                    <th className="pb-2 text-right font-medium">Success</th>
                    <th className="pb-2 text-right font-medium">Avg response</th>
                    <th className="pb-2 text-right font-medium">Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {toolRows.map((tool) => (
                    <tr key={tool.tool}>
                      <td className="py-3 pr-3 font-medium">{aiToolLabel(tool.tool)}</td>
                      <td className="py-3 text-right tabular-nums">{tool.calls}</td>
                      <td className="py-3 text-right tabular-nums">
                        {formatPercent(tool.calls - tool.errors, tool.calls)}
                      </td>
                      <td className="py-3 text-right tabular-nums">
                        {formatDuration(tool.totalMs / tool.calls)}
                      </td>
                      <td className={`py-3 text-right tabular-nums ${tool.errors > 0 ? "text-rose-600 dark:text-rose-300" : ""}`}>
                        {tool.errors}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <AdminEmptyState title="No AI calls yet" description="AI tool usage will appear here after users call an AI feature." />
          )}
        </AdminPanel>

        <AdminPanel title="Top AI users" description="Users with the most AI calls in this period.">
          {userRows.length > 0 ? (
            <div className="divide-y divide-border">
              {userRows.map((user) => (
                <div key={user.key} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium" title={user.email}>
                      {user.email}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {user.role} · last {formatDateTime(user.lastAt)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold tabular-nums">{user.calls}</p>
                    {user.errors > 0 ? (
                      <p className="text-[11px] text-rose-600 dark:text-rose-300">{user.errors} errors</p>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No user activity in this period.</p>
          )}
        </AdminPanel>
      </div>

      <AdminPanel
        title="Recent AI failures"
        description="The newest failed AI calls with the message shown to the user."
      >
        {reportedErrors.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="pb-2 text-left font-medium">When</th>
                  <th className="pb-2 text-left font-medium">Tool</th>
                  <th className="pb-2 text-left font-medium">User</th>
                  <th className="pb-2 text-left font-medium">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reportedErrors.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap py-3 pr-3 text-muted-foreground">
                      {formatDateTime(row.created_at)}
                    </td>
                    <td className="py-3 pr-3 font-medium">{aiToolLabel(row.tool)}</td>
                    <td className="max-w-[220px] break-all py-3 pr-3 text-muted-foreground">
                      {row.user_email || "Unknown user"}
                    </td>
                    <td className="py-3 text-rose-700 dark:text-rose-300">{row.error_message || "Unknown error"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No failed AI calls in this period.</p>
        )}
      </AdminPanel>
    </div>
  );
}
