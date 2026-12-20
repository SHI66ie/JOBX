"use client";

import { useState } from "react";
import Link from "next/link";
import { AIApplicationPitch } from "@/components/ai/ai-application-pitch";
import { AIJobFitAdvisor } from "@/components/ai/ai-job-fit-advisor";
import { AIMockInterview } from "@/components/ai/ai-mock-interview";
import { AISalaryAdvisor } from "@/components/ai/ai-salary-advisor";
import { ApplyButton } from "@/components/dashboard/job-card";
import { JobListingView, type ListingCompany, type ListingJob } from "@/components/jobs/job-listing-view";
import type { Applicant } from "@/components/dashboard/apply-sheet";
import type { JobFitAnalysis } from "@/lib/ai";
import type { ApplyJob } from "@/lib/jobs";

export function JobCandidateWorkspace({
  job,
  applyJobData,
  applicant,
  hasApplied,
  matchedSkills,
  candidateName,
  candidateTitle,
  candidateBio,
  candidateSkills,
}: {
  job: ListingJob & { company: ListingCompany };
  applyJobData: ApplyJob;
  applicant: Applicant;
  hasApplied: boolean;
  matchedSkills: string[];
  candidateName?: string;
  candidateTitle: string;
  candidateBio: string;
  candidateSkills: string[];
}) {
  const [strategyContext, setStrategyContext] = useState<{
    tips: string[];
    gaps: string[];
  } | null>(null);
  const [pitchOpenToken, setPitchOpenToken] = useState(0);
  const [prefillNote, setPrefillNote] = useState("");
  const [applyOpenToken, setApplyOpenToken] = useState(0);

  return (
    <div className="mt-6 space-y-6">
      <JobListingView
        job={job}
        company={job.company}
        matchedSkills={matchedSkills}
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <ApplyButton
              job={applyJobData}
              applicant={applicant}
              hasApplied={hasApplied}
              prefillNote={prefillNote}
              openToken={applyOpenToken}
            />
            <AIApplicationPitch
              jobTitle={job.title}
              companyName={job.company?.name || undefined}
              jobDescription={job.description || undefined}
              candidateName={candidateName}
              candidateTitle={candidateTitle}
              candidateBio={candidateBio}
              candidateSkills={candidateSkills}
              strategyTips={strategyContext?.tips}
              gapsToAddress={strategyContext?.gaps}
              openToken={pitchOpenToken}
              onUseInApplication={
                hasApplied
                  ? undefined
                  : (coverLetter) => {
                      setPrefillNote(coverLetter);
                      setApplyOpenToken((n) => n + 1);
                    }
              }
            />
            <AIMockInterview
              jobTitle={job.title}
              jobRequirements={job.requirements || undefined}
              candidateName={candidateName}
              candidateSkills={candidateSkills}
            />
            {hasApplied ? (
              <Link href="/dashboard/applications" className="text-[13px] font-medium text-neutral-500 hover:text-neutral-900">
                Track application
              </Link>
            ) : null}
          </div>
        }
      />

      <section aria-label="AI tools for this role" className="space-y-4 border-t border-neutral-200/80 pt-8">
        <h2 className="font-heading text-[18px] font-semibold tracking-[-0.015em] text-neutral-900">Prepare your application</h2>
        <AIJobFitAdvisor
          jobTitle={job.title}
          companyName={job.company?.name || undefined}
          jobDescription={job.description || undefined}
          jobRequirements={job.requirements || undefined}
          candidateTitle={candidateTitle}
          candidateBio={candidateBio}
          candidateSkills={candidateSkills}
          onOpenPitch={(analysis: JobFitAnalysis) => {
            setStrategyContext({
              tips: analysis.strategicAdvice,
              gaps: analysis.missingGaps,
            });
            setPitchOpenToken((n) => n + 1);
          }}
        />

        <AISalaryAdvisor
          jobTitle={job.title}
          companyName={job.company?.name || undefined}
          jobDescription={job.description || undefined}
          candidateTitle={candidateTitle}
          candidateBio={candidateBio}
          candidateSkills={candidateSkills}
        />
      </section>
    </div>
  );
}
