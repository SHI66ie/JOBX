import { createAdminClient } from "@/utils/supabase/admin";

export type LandingStats = {
  candidates: number;
  employers: number;
  openJobs: number;
  applications: number;
  hires: number;
};

/**
 * Reads live platform totals for the public landing page.
 * Returns null when the service role key is missing or a query fails,
 * so the page never shows stale or made-up numbers.
 */
export async function getLandingStats(): Promise<LandingStats | null> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }

  try {
    const admin = await createAdminClient();
    const [candidatesRes, employersRes, jobsRes, applicationsRes, hiresRes] = await Promise.all([
      admin.from("users").select("id", { count: "exact", head: true }).eq("role", "candidate"),
      admin.from("users").select("id", { count: "exact", head: true }).eq("role", "employer"),
      admin.from("jobs").select("id", { count: "exact", head: true }).in("status", ["published", "active"]),
      admin.from("applications").select("id", { count: "exact", head: true }),
      admin.from("applications").select("id", { count: "exact", head: true }).eq("status", "accepted"),
    ]);

    const results = [candidatesRes, employersRes, jobsRes, applicationsRes, hiresRes];
    if (results.some((res) => res.error || res.count === null)) return null;

    return {
      candidates: candidatesRes.count ?? 0,
      employers: employersRes.count ?? 0,
      openJobs: jobsRes.count ?? 0,
      applications: applicationsRes.count ?? 0,
      hires: hiresRes.count ?? 0,
    };
  } catch {
    return null;
  }
}
