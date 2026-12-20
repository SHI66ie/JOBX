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
 * Reads live platform totals for the public landing page in one query.
 * Uses the `get_landing_stats` SQL function (see
 * supabase/migrations/20261220_landing_stats.sql). Returns null when the
 * service role key is missing, the function is not installed, or a query
 * fails, so the page never shows stale or made-up numbers.
 */
export async function getLandingStats(): Promise<LandingStats | null> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }

  try {
    const admin = await createAdminClient();
    const { data, error } = await admin.rpc("get_landing_stats");
    if (error || !data || typeof data !== "object") return null;

    const raw = data as Record<string, unknown>;
    const totals = ["candidates", "employers", "openJobs", "applications", "hires"] as const;
    if (totals.some((key) => typeof raw[key] !== "number")) return null;
    if (!Array.isArray(raw.history)) return null;

    const history: LandingHistoryPoint[] = raw.history.map((point) => {
      const item = (point ?? {}) as Record<string, unknown>;
      return {
        label: String(item.label ?? ""),
        applicants: Number(item.applicants ?? 0),
        hires: Number(item.hires ?? 0),
      };
    });

    return {
      candidates: raw.candidates as number,
      employers: raw.employers as number,
      openJobs: raw.openJobs as number,
      applications: raw.applications as number,
      hires: raw.hires as number,
      history,
    };
  } catch {
    return null;
  }
}
