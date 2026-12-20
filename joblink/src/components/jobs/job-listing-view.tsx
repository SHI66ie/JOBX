import { RichDescription } from "@/components/jobs/rich-description";
import type { ReactNode } from "react";
import { Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/icon";
import { isRemote, jobTypeLabel, postedAgo } from "@/lib/jobs";
import { cn } from "@/lib/utils";

export type ListingJob = {
  title: string;
  description: string | null;
  requirements: string | null;
  type: string | null;
  job_type?: string | null;
  salary_range: string | null;
  location?: string | null;
  created_at: string;
};

export type ListingCompany = {
  name: string | null;
  description?: string | null;
  website?: string | null;
  team_size?: string | null;
} | null;

const TEAM_SIZE_LABELS: Record<string, string> = {
  solo: "Solo",
  small: "2–20 people",
  agency: "Agency",
  enterprise: "50+ people",
};

/**
 * A job listing as job seekers see it. Used on the candidate job page and as
 * the employer's preview; the caller supplies the action (Apply / Edit).
 */
export function JobListingView({
  job,
  company,
  action,
  matchedSkills = [],
}: {
  job: ListingJob;
  company: ListingCompany;
  action?: ReactNode;
  matchedSkills?: string[];
}) {
  const companyName = company?.name || "Company";
  const type = jobTypeLabel(job.type || job.job_type || null);
  const website = company?.website?.trim();
  const location = job.location?.trim() || "Remote";
  const companyMode = isRemote(location) ? "Hiring remotely" : "Hiring now";

  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_320px]">
      <article className="min-w-0">
        <header>
          <h1 className="text-balance text-[28px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900 sm:text-[32px]">{job.title}</h1>
          <p className="mt-2 text-[15px] text-neutral-500">
            {[companyName, type, location, `Posted ${postedAgo(job.created_at).toLowerCase()}`].filter(Boolean).join("  ·  ")}
          </p>

          {/* Pay stays above the fold on mobile, where the sidebar sits below the full description. */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand/[0.055] px-4 py-3 lg:hidden">
            <div className="min-w-0">
              <p className="text-[11.5px] font-medium uppercase tracking-wide text-neutral-500">Pay</p>
              <p className="mt-0.5 break-words text-[15px] font-semibold tabular-nums text-neutral-900">
                {job.salary_range || <span className="font-normal text-neutral-500">Not listed</span>}
              </p>
            </div>
            {type ? (
              <span className="rounded-full bg-surface px-2.5 py-1 text-[12px] font-medium text-neutral-700 ring-1 ring-inset ring-neutral-200">
                {type}
              </span>
            ) : null}
          </div>

          {action ? <div className="mt-5 lg:hidden">{action}</div> : null}
        </header>

        {matchedSkills.length ? (
          <p className="mt-5 flex items-start gap-2 text-[13.5px] leading-6 text-neutral-600">
            <Icon icon={Tick02Icon} size={16} strokeWidth={2} className="mt-1 shrink-0 text-neutral-500" />
            <span>
              Matches your skills: <span className="font-medium text-neutral-900">{matchedSkills.join(", ")}</span>
            </span>
          </p>
        ) : null}

        <section className="mt-10">
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-neutral-900">About the role</h2>
          <RichDescription value={job.description} />
        </section>

        {job.requirements ? (
          <section className="mt-10">
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-neutral-900">Requirements</h2>
            <div className="mt-3 whitespace-pre-line text-[15px] leading-7 text-neutral-700">{job.requirements}</div>
          </section>
        ) : null}

        {company?.description ? (
          <section className="mt-10">
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-neutral-900">About {companyName}</h2>
            <div className="mt-3 whitespace-pre-line text-[15px] leading-7 text-neutral-700">{company.description}</div>
          </section>
        ) : null}
      </article>

      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        {action ? <div className="hidden lg:block">{action}</div> : null}
        <dl className={cn("divide-y divide-neutral-100", action && "lg:mt-6")}>
          <Fact label="Pay">
            <span className="font-semibold tabular-nums">{job.salary_range || <span className="font-normal text-neutral-500">Not listed</span>}</span>
          </Fact>
          <Fact label="Job type">{type ?? "—"}</Fact>
          <Fact label="Location">{location}</Fact>
          <Fact label="Posted">{postedAgo(job.created_at)}</Fact>
        </dl>

        <div className="mt-6 border-t border-neutral-100 pt-6">
          <p className="text-[13px] text-neutral-500">Company</p>
          <p className="mt-2 truncate text-[14px] font-semibold text-neutral-900">{companyName}</p>
          <p className="mt-0.5 truncate text-[13px] text-neutral-500">
            {[company?.team_size ? TEAM_SIZE_LABELS[company.team_size] ?? company.team_size : null, companyMode].filter(Boolean).join(" · ")}
          </p>
          {website ? (
            <a
              href={website.startsWith("http") ? website : `https://${website}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-block text-[13px] font-medium text-brand hover:underline"
            >
              {website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
            </a>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <dt className="text-[13px] text-neutral-500">{label}</dt>
      <dd className="text-right text-[14px] text-neutral-900">{children}</dd>
    </div>
  );
}
