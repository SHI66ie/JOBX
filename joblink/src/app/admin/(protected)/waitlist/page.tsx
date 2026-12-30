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

type WaitlistRow = {
  id: string;
  email: string;
  role: string | null;
  source: string | null;
  device_hash: string | null;
  created_at: string;
};

export default async function AdminWaitlistPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const { q = "", page: pageStr = "1" } = await searchParams;
  const page = Math.max(1, parseInt(pageStr, 10) || 1);
  const offset = (page - 1) * PAGE_SIZE;
  const search = q.trim().replace(/[%_,]/g, " ").trim().slice(0, 120);

  const adminClient = await createAdminClient();
  const now = new Date();
  const since7 = new Date(now.getTime() - 7 * 86_400_000).toISOString();

  let listQuery = adminClient
    .from("waitlist_signups")
    .select("id, email, role, source, device_hash, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);

  if (search) {
    listQuery = listQuery.ilike("email", `%${search}%`);
  }

  const [listRes, totalRes, last7Res, latestRes] = await Promise.all([
    listQuery,
    adminClient.from("waitlist_signups").select("id", { count: "exact", head: true }),
    adminClient
      .from("waitlist_signups")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since7),
    adminClient
      .from("waitlist_signups")
      .select("created_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const tableMissing = isMissingTableError(listRes.error);
  const rows = (listRes.data ?? []) as WaitlistRow[];
  const count = listRes.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  const buildUrl = (p: number, nextSearch = search) => {
    const params = new URLSearchParams();
    if (nextSearch) params.set("q", nextSearch);
    if (p > 1) params.set("page", String(p));
    return `/admin/waitlist${params.toString() ? `?${params.toString()}` : ""}`;
  };
  const exportHref = `/admin/waitlist/export${search ? `?q=${encodeURIComponent(search)}` : ""}`;

  return (
    <div className="space-y-8">
      <AdminPageHeader
        title="Waitlist emails"
        description="Jobseeker waitlist signups collected from /waitlist."
        actions={
          <a
            href={exportHref}
            className={buttonVariants({ variant: "outline", size: "sm" })}
            aria-disabled={tableMissing}
          >
            Export CSV
          </a>
        }
      />

      {tableMissing ? (
        <AdminSetupNotice title="Waitlist table is not ready">
          Run <code className="font-mono">20261207_waitlist_signups.sql</code>,{" "}
          <code className="font-mono">20261216_waitlist_ip_limit.sql</code>,{" "}
          <code className="font-mono">20261216_waitlist_server_only.sql</code>, and{" "}
          <code className="font-mono">20261219_waitlist_device_limit.sql</code> in the Supabase SQL
          Editor.
        </AdminSetupNotice>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <AdminStatCard label="Total signups" value={totalRes.count ?? 0} hint="All waitlist emails" />
            <AdminStatCard label="Last 7 days" value={last7Res.count ?? 0} hint="New signups this week" />
            <AdminStatCard
              label="Latest signup"
              value={latestRes.data?.created_at ? formatDateTime(latestRes.data.created_at).split(",")[0] : "—"}
              hint={latestRes.data?.created_at ? formatDateTime(latestRes.data.created_at) : "No signups yet"}
            />
          </div>

          <form method="GET" action="/admin/waitlist" className="flex flex-col gap-2 sm:flex-row">
            <input
              type="search"
              name="q"
              defaultValue={search}
              placeholder="Search by email…"
              aria-label="Search waitlist emails"
              className="h-10 flex-1 rounded-lg border border-input bg-background px-3 text-sm shadow-sm outline-none focus:ring-2 focus:ring-ring"
            />
            <div className="flex gap-2">
              <button type="submit" className={buttonVariants({ variant: "secondary", size: "lg" })}>
                Search
              </button>
              {search ? (
                <Link href="/admin/waitlist" className={buttonVariants({ variant: "ghost", size: "lg" })}>
                  Clear
                </Link>
              ) : null}
            </div>
          </form>

          {rows.length > 0 ? (
            <>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 text-left font-medium">Email</th>
                      <th className="px-4 py-3 text-left font-medium">Role</th>
                      <th className="px-4 py-3 text-left font-medium">Source</th>
                      <th className="px-4 py-3 text-left font-medium">Signed up</th>
                      <th className="px-4 py-3 text-left font-medium">Device hash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rows.map((row) => (
                      <tr key={row.id} className="transition-colors hover:bg-muted/30">
                        <td className="px-4 py-3 font-medium break-all">{row.email}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                            {row.role || "applicant"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{row.source || "waitlist"}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                          {formatDateTime(row.created_at)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground" title={row.device_hash ?? undefined}>
                          {row.device_hash ? `${row.device_hash.slice(0, 12)}…` : "—"}
                        </td>
                      </tr>
                    ))}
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
                      <Link href={buildUrl(page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                        ← Previous
                      </Link>
                    ) : null}
                    <span className="text-sm text-muted-foreground">
                      Page {page} / {totalPages}
                    </span>
                    {page < totalPages ? (
                      <Link href={buildUrl(page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                        Next →
                      </Link>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <AdminEmptyState
              title={search ? "No waitlist emails match" : "No waitlist signups yet"}
              description={
                search
                  ? `No results for "${search}".`
                  : "New signups from /waitlist will appear here."
              }
            />
          )}
        </>
      )}
    </div>
  );
}
