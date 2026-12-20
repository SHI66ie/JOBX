"use client";

import { richTextExcerpt } from "@/lib/rich-text";
import Link from "next/link";
import { useState } from "react";
import { Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/icon";
import { ApplySheet, type Applicant } from "@/components/dashboard/apply-sheet";
import { applyJob, isNew, jobTypeLabel, jobTypeOf, postedAgo, type ApplyJob, type JobListing } from "@/lib/jobs";
import { cn } from "@/lib/utils";

/** One job in the feed: a full-width row, scannable at a glance. */
export function JobRow({
  job,
  applicant,
  hasApplied,
  matchedSkills,
}: {
  job: JobListing;
  applicant: Applicant;
  hasApplied: boolean;
  matchedSkills: string[];
}) {
  const [expanded, setExpanded] = useState(false);
  const type = jobTypeLabel(jobTypeOf(job));
  const description = richTextExcerpt(job.description ?? "");
  const isLong = description.length > 220;
  const company = job.company?.name?.trim();
  const where = [job.location?.trim(), type].filter(Boolean).join(" · ");
  const salary = job.salary_range?.trim();
  const shownSkills = matchedSkills.slice(0, 4);
  const extraSkills = matchedSkills.length - shownSkills.length;

  return (
    <article className="group relative px-1 py-5 transition-colors sm:px-5 sm:hover:bg-neutral-50/80">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="font-heading text-[17px] font-semibold leading-snug text-neutral-900">
            <Link href={`/dashboard/jobs/${job.id}`} className="hover:text-brand hover:underline hover:decoration-brand/30 hover:underline-offset-4">
              {job.title}
            </Link>
          </h3>
          {company || where ? (
            <p className="mt-1 text-[14px] text-neutral-500">
              {company ? <span className="font-medium text-neutral-800">{company}</span> : null}
              {company && where ? "  ·  " : null}
              {where}
            </p>
          ) : null}
        </div>
        <ApplyButton job={applyJob(job)} applicant={applicant} hasApplied={hasApplied} />
      </div>

      <div className="mt-2.5">
        {salary ? (
          <p className="inline-flex max-w-full flex-wrap items-baseline gap-x-1.5 rounded-lg bg-brand/[0.06] px-2.5 py-1 text-[13.5px] font-semibold tabular-nums text-brand">
            <span className="text-[11px] font-medium uppercase tracking-wide opacity-70">Pay</span>
            <span className="min-w-0 break-words">{salary}</span>
          </p>
        ) : (
          <p className="text-[13px] text-neutral-500">Pay not listed</p>
        )}
      </div>

      {description ? (
        <p className={cn("mt-2 whitespace-pre-line text-[14px] leading-6 text-neutral-700", !expanded && "line-clamp-2")}>
          {description}
        </p>
      ) : null}
      {isLong ? (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="mt-1 text-[13px] font-medium text-brand hover:underline"
        >
          {expanded ? "Show less" : "Read more"}
        </button>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-neutral-500">
        {matchedSkills.length ? (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-medium text-brand">
              <Icon icon={Tick02Icon} size={14} strokeWidth={2.2} />
              Matches {matchedSkills.length} of your {matchedSkills.length === 1 ? "skill" : "skills"}
            </span>
            <span className="text-neutral-600">{shownSkills.join(", ")}{extraSkills > 0 ? ` +${extraSkills}` : ""}</span>
          </span>
        ) : null}
        <span className="inline-flex items-center gap-2">
          Posted {postedAgo(job.created_at).toLowerCase()}
          {isNew(job.created_at) ? <span className="font-medium text-brand">· New</span> : null}
        </span>
      </div>
    </article>
  );
}

export function ApplyButton({
  job,
  applicant,
  hasApplied,
  prefillNote,
  openToken,
}: {
  job: ApplyJob;
  applicant: Applicant;
  hasApplied: boolean;
  prefillNote?: string;
  openToken?: number;
}) {
  const [applied, setApplied] = useState(hasApplied);
  const [open, setOpen] = useState(false);
  const [dismissedToken, setDismissedToken] = useState(0);
  const isOpen = open || (Boolean(openToken) && openToken !== dismissedToken && !applied);

  return (
    <>
      {applied ? (
        <span className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-neutral-100 px-3.5 text-[13px] font-medium text-neutral-700">
          <Icon icon={Tick02Icon} size={15} strokeWidth={2.2} className="text-neutral-500" />
          Applied
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-9 shrink-0 items-center rounded-lg bg-brand px-4 text-[13px] font-medium text-brand-fg transition-[background-color,transform] hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 active:scale-[0.98]"
        >
          Apply now
        </button>
      )}
      <ApplySheet
        key={prefillNote || "default"}
        open={isOpen}
        onClose={() => {
          setOpen(false);
          if (openToken) setDismissedToken(openToken);
        }}
        job={job}
        applicant={applicant}
        onApplied={() => setApplied(true)}
        initialNote={prefillNote}
      />
    </>
  );
}
