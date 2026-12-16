import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowDown01Icon, SparklesIcon } from "@hugeicons/core-free-icons";
import { createClient } from "@/utils/supabase/server";
import { JobRow } from "@/components/dashboard/job-card";
import { JobFilters } from "@/components/dashboard/job-filters";
import { JobSearch } from "@/components/dashboard/job-search";
import { PromoCarousel } from "@/components/dashboard/promo-carousel";
import { EmptyJobsArt } from "@/components/dashboard/empty-jobs-art";
import { UserAvatar } from "@/components/ui/user-avatar";
import { AINicheSearch } from "@/components/dashboard/ai-niche-search";
import { AICVArranger } from "@/components/ai/ai-cv-arranger";
import { Icon } from "@/components/ui/icon";
import { JOB_TYPES, jobTypeOf, matchSkills, sanitizeSearch, type JobListing } from "@/lib/jobs";
import { profileStrength } from "@/lib/profile";
import { loadCandidateProfile } from "@/lib/public-user";
import { signResume } from "@/lib/resumes";
import { cn } from "@/lib/utils";

type SearchParams = { q?: string; type?: string | string[]; tab?: string; hide?: string };

/** "react" and "React" are one skill. Keep the nicer-cased spelling, in first-seen order. */
function tidySkills(list: string[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of list) {
    const skill = raw.trim();
    if (!skill) continue;
    const key = skill.toLowerCase();
    const prev = seen.get(key);
    if (!prev || (prev === prev.toLowerCase() && skill !== skill.toLowerCase())) {
      seen.set(key, skill);
    }
  }
  return Array.from(seen.values());
}

export default async function JobBoardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/");
  }

  const meta = user.user_metadata ?? {};
  const profile = await loadCandidateProfile(supabase, user);
  const applicant = { ...profile, email: user.email ?? "", resumeViewUrl: await signResume(supabase, profile.resumeUrl) };
  const skills = tidySkills(profile.skills);

  const params = await searchParams;
  const q = sanitizeSearch(params.q ?? "");
  const validTypes = new Set<string>(JOB_TYPES.map((type) => type.value));
  const types = (Array.isArray(params.type) ? params.type : params.type ? [params.type] : []).filter((type) =>
    validTypes.has(type),
  );
  const tab = params.tab === "recent" || !skills.length ? "recent" : "best";
  const hideApplied = params.hide === "applied";

  let query = supabase
    .from("jobs")
    .select("id, title, description, requirements, location, type, job_type, salary_range, created_at, company:companies (name)")
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(100);

  const terms = q
    ? Array.from(new Set(q.split(/\s+/).map((term) => term.trim()).filter((term) => term.length >= 2))).slice(0, 5)
    : [];

  if (terms.length > 0) {
    query = query.or(
      terms.flatMap((term) => [`title.ilike.%${term}%`, `description.ilike.%${term}%`, `requirements.ilike.%${term}%`]).join(","),
    );
  } else if (q) {
    query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%,requirements.ilike.%${q}%`);
  }
  if (types.length) query = query.or(`type.in.(${types.join(",")}),job_type.in.(${types.join(",")})`);

  const [{ data: jobRows }, { data: typeRows }, { data: applications }] = await Promise.all([
    query,
    supabase.from("jobs").select("type, job_type").eq("status", "published"),
    supabase.from("applications").select("job_id").eq("candidate_id", user.id),
  ]);

  const appliedJobIds = new Set((applications ?? []).map((app) => app.job_id as string));
  const counts: Record<string, number> = {};
  for (const row of typeRows ?? []) {
    const type = jobTypeOf(row);
    if (type) counts[type] = (counts[type] ?? 0) + 1;
  }

  const lowerTerms = terms.map((term) => term.toLowerCase());
  const termScore = (job: JobListing) => {
    if (!lowerTerms.length) return 0;
    const haystack = `${job.title} ${job.description ?? ""} ${job.requirements ?? ""}`.toLowerCase();
    return lowerTerms.reduce((acc, term) => acc + (haystack.includes(term) ? 1 : 0), 0);
  };

  const feed = ((jobRows ?? []) as unknown as JobListing[])
    .filter((job) => !hideApplied || !appliedJobIds.has(job.id))
    .map((job) => ({ job, matched: matchSkills(job, skills), queryHits: termScore(job) }));

  // Best matches: most query-term hits first (when searching), then overlapping skills, then recency.
  if (lowerTerms.length > 0) {
    feed.sort((a, b) => b.queryHits - a.queryHits || b.matched.length - a.matched.length);
  } else if (tab === "best") {
    feed.sort((a, b) => b.matched.length - a.matched.length);
  }

  const isFiltered = Boolean(q || types.length || hideApplied);

  // A search with no hits should never leave the page empty: show what is open right now instead.
  let openNow: { job: JobListing; matched: string[] }[] = [];
  if (!feed.length && isFiltered) {
    const { data: latest } = await supabase
      .from("jobs")
      .select("id, title, description, requirements, location, type, job_type, salary_range, created_at, company:companies (name)")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(8);
    openNow = ((latest ?? []) as unknown as JobListing[])
      .filter((job) => !hideApplied || !appliedJobIds.has(job.id))
      .slice(0, 5)
      .map((job) => ({ job, matched: matchSkills(job, skills) }));
  }

  const { firstName, lastName, title } = profile;
  const fullName = [firstName, lastName].filter(Boolean).join(" ") || "Your profile";
  const avatarUrl = String(meta.avatar_url || meta.picture || "") || null;

  // Drives the "Boost your chances" slide (hidden at 100%).
  const strength = profileStrength(profile);

  function tabHref(next: "best" | "recent") {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    types.forEach((type) => search.append("type", type));
    if (hideApplied) search.set("hide", "applied");
    if (next === "recent") search.set("tab", "recent");
    const qs = search.toString();
    return qs ? `/dashboard?${qs}` : "/dashboard";
  }

  const hidden: Record<string, string | string[]> = {};
  if (types.length) hidden.type = types;
  if (tab === "recent" && skills.length) hidden.tab = "recent";
  if (hideApplied) hidden.hide = "applied";

  const nicheJobs = feed.slice(0, 15).map(({ job }) => ({
    id: job.id,
    title: job.title,
    company: job.company?.name ?? undefined,
    salary_range: job.salary_range ?? undefined,
    type: jobTypeOf(job) ?? undefined,
    description: job.description ?? undefined,
    requirements: job.requirements ?? undefined,
  }));

  return (
    <div className="mx-auto grid max-w-7xl gap-10 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-14 lg:px-8 lg:py-10">
      <section aria-labelledby="feed-heading" className="min-w-0">
        <div className="mb-8">
          <PromoCarousel strength={strength} />
        </div>

        <div>
          <h1 id="feed-heading" className="text-[26px] font-semibold tracking-[-0.03em] text-neutral-900">
            {firstName ? `Jobs for you, ${firstName}` : "Jobs for you"}
          </h1>
          <p className="mt-1.5 text-[14px] leading-6 text-neutral-600">
            Search open roles, or tell AI what kind of work you want.
          </p>
        </div>

        {/* One primary search box. The plain-language helper stays closed until someone wants it. */}
        <div className="mt-5">
          <JobSearch q={q} hidden={hidden} />
        </div>

        <details className="group mt-3">
          <summary className="flex w-fit max-w-full cursor-pointer list-none items-start gap-2 text-left text-[13.5px] font-medium text-neutral-600 transition-colors hover:text-neutral-900 [&::-webkit-details-marker]:hidden">
            <Icon icon={SparklesIcon} size={16} className="mt-0.5 shrink-0 text-brand" />
            <span>Not sure what to search? Describe the work you want in your own words</span>
            <Icon
              icon={ArrowDown01Icon}
              size={16}
              className="mt-0.5 shrink-0 text-neutral-400 transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="mt-3">
            <AINicheSearch
              candidateTitle={profile.title}
              candidateBio={profile.bio}
              candidateSkills={skills}
              jobs={nicheJobs}
            />
          </div>
        </details>

        {/* Mobile filters sit above the feed, where they are easy to find. */}
        <div className="mt-5 lg:hidden">
          <JobFilters counts={counts} placement="mobile" />
        </div>

        <div className="mt-6 flex items-end justify-between gap-4 border-b border-neutral-200">
          <nav aria-label="Job feed" className="-mb-px flex gap-6">
            {skills.length ? (
              <FeedTab href={tabHref("best")} active={tab === "best"}>
                Best matches
              </FeedTab>
            ) : null}
            <FeedTab href={tabHref("recent")} active={tab === "recent"}>
              Most recent
            </FeedTab>
          </nav>
          <p className="pb-3 text-[13.5px] text-neutral-500">
            {feed.length} {feed.length === 1 ? "job" : "jobs"}
            {q ? ` for “${q}”` : ""}
          </p>
        </div>

        {feed.length ? (
          <div className="mt-2 divide-y divide-neutral-200/80">
            {feed.map(({ job, matched }) => (
              <div key={job.id}>
                <JobRow job={job} applicant={applicant} hasApplied={appliedJobIds.has(job.id)} matchedSkills={matched} />
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-6">
            <div className="flex flex-col items-center rounded-2xl bg-neutral-50/70 px-6 pb-10 pt-10 text-center">
              <EmptyJobsArt variant={isFiltered ? "search" : "empty"} />
              <p className="mt-5 text-[17px] font-semibold tracking-[-0.015em] text-neutral-900">
                {isFiltered ? (q ? `Nothing open for “${q}” right now` : "No jobs fit those filters") : "No open jobs yet"}
              </p>
              <p className="mt-1.5 max-w-sm text-[14.5px] leading-6 text-neutral-600">
                {isFiltered
                  ? openNow.length
                    ? "Here is what employers have posted most recently."
                    : "Try a shorter keyword or remove a filter."
                  : "New roles go up most days. Check back soon."}
              </p>
              {isFiltered ? (
                <Link
                  href="/dashboard"
                  className="mt-5 rounded-full bg-surface px-4 py-2 text-[13.5px] font-medium text-neutral-800 ring-1 ring-inset ring-neutral-200 hover:bg-neutral-50"
                >
                  Clear search
                </Link>
              ) : null}
            </div>

            {openNow.length ? (
              <div className="mt-8">
                <h2 className="text-[15px] font-semibold text-neutral-900">Open now</h2>
                <div className="mt-2 divide-y divide-neutral-200/80">
                  {openNow.map(({ job, matched }) => (
                    <div key={job.id}>
                      <JobRow job={job} applicant={applicant} hasApplied={appliedJobIds.has(job.id)} matchedSkills={matched} />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>

      <aside className="space-y-8 lg:pt-1">
        <div>
          <div className="flex items-center gap-3">
            <UserAvatar seed={user.email || fullName} imageUrl={avatarUrl} size={48} />
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-neutral-900">{fullName}</p>
              <p className="truncate text-[13.5px] text-neutral-500">{title || "Add a professional title"}</p>
            </div>
          </div>

          {skills.length ? (
            <p className="mt-4 text-[13.5px] leading-6 text-neutral-600">
              {skills.slice(0, 8).join(", ")}
              {skills.length > 8 ? ` and ${skills.length - 8} more` : ""}
            </p>
          ) : (
            <p className="mt-4 text-[13.5px] leading-6 text-neutral-600">
              Add your skills so we can put the best-fitting jobs first.
            </p>
          )}

          <div className="mt-4 flex flex-col items-start gap-2.5 text-[13.5px]">
            {appliedJobIds.size ? (
              <Link
                href="/dashboard/applications"
                className="font-medium text-neutral-900 underline decoration-neutral-300 underline-offset-4 hover:decoration-neutral-900"
              >
                {appliedJobIds.size} {appliedJobIds.size === 1 ? "application" : "applications"} sent
              </Link>
            ) : (
              <p className="text-neutral-500">You haven&apos;t applied to anything yet.</p>
            )}
            <Link
              href="/dashboard/settings"
              className="font-medium text-brand underline decoration-brand/30 underline-offset-4 hover:decoration-brand"
            >
              Edit profile
            </Link>
            {/* The only entry point to the CV tool on this page. */}
            <AICVArranger
              initialProfile={profile}
              label="Tidy up my CV"
              triggerClassName="text-left font-medium text-brand underline decoration-brand/30 underline-offset-4 hover:decoration-brand"
            />
          </div>
        </div>

        <div className="hidden border-t border-neutral-200 pt-6 lg:block">
          <JobFilters counts={counts} placement="desktop" />
        </div>
      </aside>
    </div>
  );
}

function FeedTab({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        "border-b-2 pb-3 text-[14.5px] transition-colors",
        active ? "border-brand font-medium text-neutral-900" : "border-transparent text-neutral-500 hover:text-neutral-900",
      )}
    >
      {children}
    </Link>
  );
}
