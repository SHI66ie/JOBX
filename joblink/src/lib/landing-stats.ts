import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";

export type LandingHistoryPoint = {
  label: string;
  applicants: number;
  hires: number;
};

export type LandingStats = {
  candidates: number;
  employers: number;
  openJobs: number;
  applications: number;
  hires: number;
  history: LandingHistoryPoint[];
};

/**
 * Reads live platform totals for the public landing page.
 * Returns null when the service role key is missing or a query fails,
 * so the page never shows stale or made-up numbers.
 */
async function loadLandingStats(): Promise<LandingStats | null> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }

  try {
    const admin = await createAdminClient();
    const now = new Date();
    const monthStarts = Array.from({ length: 6 }, (_, i) => {
      return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - i), 1));
    });

    const baseQuery = Promise.all([
      admin.from("users").select("id", { count: "exact", head: true }).eq("role", "candidate"),
      admin.from("users").select("id", { count: "exact", head: true }).eq("role", "employer"),
      admin.from("jobs").select("id", { count: "exact", head: true }).in("status", ["published", "active"]),
      admin.from("applications").select("id", { count: "exact", head: true }),
      admin.from("applications").select("id", { count: "exact", head: true }).eq("status", "accepted"),
    ]);

    const historyQuery = Promise.all(
      monthStarts.map(async (start) => {
        const nextMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
        const cutoff = nextMonth.toISOString();
        const [applicantsRes, hiresRes] = await Promise.all([
          admin
            .from("users")
            .select("id", { count: "exact", head: true })
            .eq("role", "candidate")
            .lt("created_at", cutoff),
          admin
            .from("applications")
            .select("id", { count: "exact", head: true })
            .eq("status", "accepted")
            .lt("created_at", cutoff),
        ]);
        return {
          label: new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(start),
          applicantsRes,
          hiresRes,
        };
      }),
    );

    const [baseResults, historyResults] = await Promise.all([baseQuery, historyQuery]);
    const [candidatesRes, employersRes, jobsRes, applicationsRes, hiresRes] = baseResults;

    const allResults = [
      ...baseResults,
      ...historyResults.flatMap((item) => [item.applicantsRes, item.hiresRes]),
    ];
    if (allResults.some((res) => res.error || res.count === null)) return null;

    const history: LandingHistoryPoint[] = historyResults.map((item) => ({
      label: item.label,
      applicants: item.applicantsRes.count ?? 0,
      hires: item.hiresRes.count ?? 0,
    }));

    return {
      candidates: candidatesRes.count ?? 0,
      employers: employersRes.count ?? 0,
      openJobs: jobsRes.count ?? 0,
      applications: applicationsRes.count ?? 0,
      hires: hiresRes.count ?? 0,
      history,
    };
  } catch {
    return null;
  }
}

/**
 * Caches the live totals for 60 seconds so homepage visits reuse the same
 * database reads. The visualisers update within one minute of a change.
 */
export const getLandingStats = unstable_cache(loadLandingStats, ["landing-stats"], {
  revalidate: 60,
});
