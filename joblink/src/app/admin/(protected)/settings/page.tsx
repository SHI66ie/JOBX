import Link from "next/link";
import { requireAdminPage } from "@/lib/admin-auth";
import { createAdminClient } from "@/utils/supabase/admin";
import { buttonVariants } from "@/components/ui/button";
import {
  AdminEmptyState,
  AdminPageHeader,
  AdminPanel,
  AdminSetupNotice,
} from "@/components/admin/admin-ui";
import { formatDateTime, isMissingTableError } from "@/lib/admin-format";
import { getSignupSetting } from "@/lib/app-settings";
import { AddUserForm, ChangePasswordForm, SignupsToggleForm } from "./settings-forms";

export const dynamic = "force-dynamic";

const EVENT_LABELS: Record<string, string> = {
  admin_action: "Admin action",
  signed_in: "Sign in",
};

type AdminLogRow = {
  id: number;
  actor_email: string | null;
  event_type: string;
  description: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

function describeMetadata(metadata: Record<string, unknown> | null): string {
  if (!metadata || typeof metadata !== "object") return "";
  return Object.entries(metadata)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .slice(0, 3)
    .map(([key, value]) => `${key.replace(/_/g, " ")}: ${String(value)}`)
    .join(" · ");
}

export default async function AdminSettingsPage() {
  const session = await requireAdminPage();
  const adminClient = await createAdminClient();

  const { data: logData, error: logError } = await adminClient
    .from("activity_events")
    .select("id, actor_email, event_type, description, metadata, created_at")
    .eq("actor_role", "admin")
    .in("event_type", ["admin_action", "signed_in"])
    .order("created_at", { ascending: false })
    .limit(50);

  const logMissing = isMissingTableError(logError);
  const logFailed = Boolean(logError) && !logMissing;
  const logs = (logData ?? []) as AdminLogRow[];
  const signupSetting = await getSignupSetting();

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="Settings"
        description="Create user accounts, change your password, control signups, and review admin activity."
      />

      <AdminPanel
        title="New signups"
        description="Pause or resume new account signups. Existing users can still sign in."
      >
        {signupSetting.ready ? (
          <SignupsToggleForm enabled={signupSetting.enabled} />
        ) : (
          <AdminSetupNotice title="Signup setting is not ready">
            Run <code className="font-mono">supabase/migrations/20261218_signup_control.sql</code> in the Supabase SQL Editor to control new signups.
          </AdminSetupNotice>
        )}
      </AdminPanel>

      <div className="grid gap-6 xl:grid-cols-2">
        <AdminPanel
          title="Add a user"
          description="Create an account for a candidate, employer, or another admin."
        >
          <AddUserForm />
        </AdminPanel>

        <AdminPanel
          title="Change password"
          description={`Update the password for ${session.email || "your admin account"}.`}
        >
          <ChangePasswordForm />
        </AdminPanel>
      </div>

      <AdminPanel
        title="Admin log"
        description="Recent sign-ins and changes made by admins."
        action={
          <Link
            href="/admin/activity"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            All activity
          </Link>
        }
      >
        {logMissing ? (
          <AdminSetupNotice title="Activity table is not ready">
            Run <code className="font-mono">supabase/migrations/20261217_admin_analytics.sql</code>{" "}
            in the Supabase SQL Editor to record admin activity.
          </AdminSetupNotice>
        ) : logFailed ? (
          <p className="text-sm text-muted-foreground">
            Could not load the admin log. Check the Supabase server connection and service role key.
          </p>
        ) : logs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="pb-2 text-left font-medium">When</th>
                  <th className="pb-2 text-left font-medium">Admin</th>
                  <th className="pb-2 text-left font-medium">Event</th>
                  <th className="pb-2 text-left font-medium">Description</th>
                  <th className="pb-2 text-left font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {logs.map((log) => (
                  <tr key={log.id} className="align-top">
                    <td className="whitespace-nowrap py-3 pr-3 text-muted-foreground">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="max-w-[220px] break-all py-3 pr-3 font-medium">
                      {log.actor_email || "Unknown admin"}
                    </td>
                    <td className="py-3 pr-3">
                      <span className="inline-flex whitespace-nowrap rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                        {EVENT_LABELS[log.event_type] ?? log.event_type.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="max-w-[320px] py-3 pr-3">{log.description}</td>
                    <td className="max-w-[240px] py-3 text-xs text-muted-foreground">
                      {describeMetadata(log.metadata) || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <AdminEmptyState
            title="No admin activity yet"
            description="Admin sign-ins and changes will appear here."
          />
        )}
      </AdminPanel>
    </div>
  );
}
