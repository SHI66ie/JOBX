"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/icon";
import { actionMatchJobsToNiche, actionParseNicheSearch } from "@/app/actions/ai";
import type { JobNicheMatch, NicheMatchJobInput, NicheSearchAnalysis } from "@/lib/ai";

const NICHE_PRESETS = [
  { label: "Match my CV", query: "match-my-cv" },
  { label: "React & Next.js", query: "React Next.js" },
  { label: "Full-Stack Engineer", query: "Full-Stack Engineer" },
  { label: "Product Design", query: "Product Design Figma" },
  { label: "Growth & Marketing", query: "Growth Marketing SEO" },
];

export function AINicheSearch({
  candidateTitle = "",
  candidateBio = "",
  candidateSkills = [],
  jobs = [],
}: {
  candidateTitle?: string;
  candidateBio?: string;
  candidateSkills?: string[];
  jobs?: NicheMatchJobInput[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [prompt, setPrompt] = useState("");
  const [analysis, setAnalysis] = useState<NicheSearchAnalysis | null>(null);
  const [cvMatches, setCvMatches] = useState<JobNicheMatch[] | null>(null);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [isSearching, startSearching] = useTransition();
  const [isMatchingCv, startMatchingCv] = useTransition();

  const jobMap = new Map(jobs.map((j) => [j.id, j]));

  function executeSearch(query: string, types?: string[]) {
    const params = new URLSearchParams(searchParams.toString());
    if (query) {
      params.set("q", query);
    } else {
      params.delete("q");
    }

    if (types && types.length > 0) {
      params.delete("type");
      types.forEach((t) => params.append("type", t));
    }

    params.set("tab", "best");

    const qs = params.toString();
    router.push(qs ? `/dashboard?${qs}` : "/dashboard");
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    setMatchError(null);
    setCvMatches(null);
    setStatusMessage("Analyzing your search query with AI.");

    startSearching(async () => {
      const res = await actionParseNicheSearch(prompt);
      if (res.data?.searchKeywords) {
        setAnalysis(res.data);
        setStatusMessage(`Detected niche ${res.data.detectedNiche}. Showing matching jobs.`);
        executeSearch(res.data.searchKeywords, res.data.inferredJobTypes);
      } else {
        setAnalysis(null);
        if (res.error) setMatchError(res.error);
        setStatusMessage(`Searching for ${prompt.trim()}.`);
        executeSearch(prompt);
      }
    });
  }

  function handleMatchMyCv() {
    setMatchError(null);
    setAnalysis(null);
    if (!candidateTitle.trim() && !candidateBio.trim() && candidateSkills.length === 0) {
      const msg = "Add a title, bio, or skills in Settings so we can match jobs to your CV.";
      setMatchError(msg);
      setStatusMessage(msg);
      return;
    }
    if (!jobs.length) {
      const msg = "No open jobs available to match right now.";
      setMatchError(msg);
      setStatusMessage(msg);
      return;
    }

    setStatusMessage("Matching open jobs to your CV.");
    startMatchingCv(async () => {
      const res = await actionMatchJobsToNiche({
        candidateTitle: candidateTitle || undefined,
        candidateBio: candidateBio || undefined,
        candidateSkills,
        targetNiche: candidateTitle || undefined,
        jobs,
      });

      if (res.error || !res.data) {
        const msg = res.error || "Failed to match jobs to your CV.";
        setMatchError(msg);
        setStatusMessage(msg);
        return;
      }

      const sorted = [...res.data.matches].sort((a, b) => b.fitScore - a.fitScore).slice(0, 5);
      setCvMatches(sorted);
      setStatusMessage(`Found ${sorted.length} CV job matches.`);
    });
  }

  function handlePresetClick(query: string) {
    if (query === "match-my-cv") {
      handleMatchMyCv();
      return;
    }
    setCvMatches(null);
    setMatchError(null);
    setAnalysis(null);
    setPrompt(query);
    setStatusMessage(`Searching for ${query}.`);
    executeSearch(query);
  }

  const busy = isSearching || isMatchingCv;

  return (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand/10 text-brand">
            <Icon icon={Search01Icon} size={16} />
          </div>
          <span className="text-[13.5px] font-semibold text-neutral-900">
            Find the right fit
          </span>
        </div>
        <span className="text-[12px] text-neutral-500">
          Tell us what you’re looking for in your own words, or match jobs to your CV
        </span>
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </p>

      <form onSubmit={handleSearchSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-neutral-400">
            <Icon icon={Search01Icon} size={17} />
          </div>
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. 'Senior remote React & TypeScript' or 'Entry-level product design'"
            className="h-11 w-full rounded-xl border border-neutral-200 bg-surface pl-10 pr-4 text-[13.5px] text-neutral-900 placeholder:text-neutral-400 shadow-2xs focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-[13px] font-medium text-brand-fg transition-colors hover:bg-brand-hover disabled:opacity-60 sm:w-auto"
        >
          {isSearching ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-fg border-t-transparent" />
          ) : (
            <>
              <span>Find Niche</span>
              <Icon icon={ArrowRight01Icon} size={15} />
            </>
          )}
        </button>
      </form>

      {/* Preset pills */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[12px] font-medium text-neutral-500">Quick picks:</span>
        {NICHE_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            disabled={busy}
            onClick={() => handlePresetClick(preset.query)}
            className="rounded-full border border-neutral-200 bg-surface px-2.5 py-1 text-[12px] font-medium text-neutral-700 transition-colors hover:border-brand/40 hover:bg-brand/[0.06] hover:text-brand disabled:opacity-60"
          >
            {preset.query === "match-my-cv" && isMatchingCv ? "Matching CV…" : preset.label}
          </button>
        ))}
      </div>

      {analysis ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-brand/15 bg-surface px-3.5 py-2.5 text-[12.5px] text-neutral-700">
          <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-[11px] font-semibold text-brand">
            {analysis.detectedNiche}
          </span>
          <span>{analysis.summary}</span>
        </div>
      ) : null}

      {matchError ? (
        <p role="alert" className="mt-3 text-[12.5px] text-neutral-700">
          {matchError}
        </p>
      ) : null}

      {cvMatches && cvMatches.length > 0 ? (
        <div className="mt-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-[12.5px] font-semibold text-neutral-900">Best matches for your CV</p>
            <button
              type="button"
              onClick={() => setCvMatches(null)}
              className="text-[12px] text-neutral-500 hover:text-neutral-800"
            >
              Dismiss
            </button>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {cvMatches.map((match) => {
              const job = jobMap.get(match.jobId);
              if (!job) return null;
              return (
                <Link
                  key={match.jobId}
                  href={`/dashboard/jobs/${match.jobId}`}
                  className="block rounded-xl border border-neutral-200/80 bg-surface p-3.5 transition-colors hover:border-brand/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-neutral-900">{job.title}</p>
                      <p className="truncate text-[12px] text-neutral-500">{job.company || "Company"}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-bold text-brand">
                      {match.fitScore}%
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] text-neutral-600">{match.headline}</p>
                  {match.matchingHighlights?.[0] ? (
                    <p className="mt-1 text-[11.5px] text-brand">✓ {match.matchingHighlights[0]}</p>
                  ) : null}
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
