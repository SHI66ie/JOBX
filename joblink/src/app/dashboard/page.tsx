import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { JobRow } from "@/components/dashboard/job-card";
import { ActiveJobFilters, JobFilters } from "@/components/dashboard/job-filters";
import { JobSearch } from "@/components/dashboard/job-search";
import { EmptyJobsArt } from "@/components/dashboard/empty-jobs-art";
import { UserAvatar } from "@/components/ui/user-avatar";
import { AINicheSearch } from "@/components/dashboard/ai-niche-search";
import { AICVArranger } from "@/components/ai/ai-cv-arranger";
import { JOB_TYPES, jobTypeOf, matchSkills, sanitizeSearch, type JobListing } from "@/lib/jobs";
import { profileStrength } from "@/lib/profile";
import { loadCandidateProfile } from "@/lib/public-user";
import { signResume } from "@/lib/resumes";
import { cn } from "@/lib/utils";

type SearchParams = { q?: string; type?: string | string[]; tab?: string; hide?: string; pay?: string };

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
  const skills = profile.skills;

  const params = await searchParams;
  const q = sanitizeSearch(params.q ?? "");
  const validTypes = new Set<string>(JOB_TYPES.map((type) => type.value));
  const types = (Array.isArray(params.type) ? params.type : params.type ? [params.type] : []).filter((type) =>
    validTypes.has(type),
  );
  const tab = params.tab === "recent" || !skills.length ? "recent" : "best";
  const hideApplied = params.hide === "applied";
  const onlyWithPay = params.pay === "listed";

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
    .filter((job) => (!hideApplied || !appliedJobIds.has(job.id)) && (!onlyWithPay || Boolean(job.salary_range?.trim())))
    .map((job) => ({ job, matched: matchSkills(job, skills), queryHits: termScore(job) }));

  // Best matches: most query-term hits first (when searching), then overlapping skills, then recency.
  if (lowerTerms.length > 0) {
    feed.sort((a, b) => b.queryHits - a.queryHits || b.matched.length - a.matched.length);
  } else if (tab === "best") {
    feed.sort((a, b) => b.matched.length - a.matched.length);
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
    if (onlyWithPay) search.set("pay", "listed");
    if (next === "recent") search.set("tab", "recent");
    const qs = search.toString();
    return qs ? `/dashboard?${qs}` : "/dashboard";
  }

  const hidden: Record<string, string | string[]> = {};
  if (types.length) hidden.type = types;
  if (tab === "recent" && skills.length) hidden.tab = "recent";
  if (hideApplied) hidden.hide = "applied";
  if (onlyWithPay) hidden.pay = "listed";

  const isFiltered = Boolean(q || types.length || hideApplied || onlyWithPay);

  const fallbackRecentRows =
    isFiltered && feed.length === 0
      ? (
          await supabase
            .from("jobs")
            .select("id, title, description, requirements, location, type, job_type, salary_range, created_at, company:companies (name)")
            .eq("status", "published")
            .order("created_at", { ascending: false })
            .limit(5)
        ).data ?? []
      : [];

  const fallbackFeed = (fallbackRecentRows as unknown as JobListing[]).map((job) => ({
    job,
    matched: matchSkills(job, skills),
  }));

  const aiJobs = (feed.length ? feed : fallbackFeed).slice(0, 15).map(({ job }) => ({
    id: job.id,
    title: job.title,
    company: job.company?.name ?? undefined,
    salary_range: job.salary_range ?? undefined,
    type: jobTypeOf(job) ?? undefined,
    description: job.description ?? undefined,
    requirements: job.requirements ?? undefined,
  }));

  return (
    <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-10 lg:px-8 lg:py-10">
      <section aria-labelledby="feed-heading" className="min-w-0">
        <h1 id="feed-heading" className="font-heading text-[26px] font-semibold text-neutral-900">
          {firstName ? `Welcome back, ${firstName}` : "Welcome back"}
        </h1>
        <p className="mt-1 text-[15px] text-neutral-600">Here are the latest roles that suit you.</p>

        <div className="mt-5 lg:sticky lg:top-16 lg:z-30 lg:-mx-2 lg:rounded-b-2xl lg:bg-surface/95 lg:px-2 lg:py-2.5 lg:backdrop-blur">
          <JobSearch q={q} hidden={hidden} />
        </div>

        <details className="group mt-3">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-[13px] font-medium text-brand hover:underline">
            <span className="group-open:hidden">Not sure what to look for? Tell us what you’re after</span>
            <span className="hidden group-open:inline">Hide</span>
          </summary>
          <div className="mt-3">
            <AINicheSearch
              candidateTitle={profile.title}
              candidateBio={profile.bio}
              candidateSkills={skills}
              jobs={aiJobs}
            />
          </div>
        </details>

        <div className="mt-4 lg:hidden">
          <JobFilters counts={counts} mode="mobile" />
        </div>

        <div className="mt-6 flex items-end justify-between gap-4 border-b border-neutral-200">
          <nav aria-label="Job feed" className="-mb-px flex gap-6">
            {skills.length ? (
              <FeedTab href={tabHref("best")} active={tab === "best"}>
                Best for you
              </FeedTab>
            ) : null}
            <FeedTab href={tabHref("recent")} active={tab === "recent"}>
              Most recent
            </FeedTab>
          </nav>
          <p aria-live="polite" className="pb-3 text-[13px] tabular-nums text-neutral-500">
            {feed.length} {feed.length === 1 ? "job" : "jobs"}
            {q ? ` for “${q}”` : ""}
          </p>
        </div>

        <ActiveJobFilters />

        {tab === "best" ? (
          <p className="mt-4 text-[13px] text-neutral-500">
            Sorted by how closely each job fits the skills on your profile.
          </p>
        ) : null}

        {feed.length ? (
          <div className="mt-2 divide-y divide-neutral-200/80">
            {feed.map(({ job, matched }) => (
              <div key={job.id}>
                <JobRow job={job} applicant={applicant} hasApplied={appliedJobIds.has(job.id)} matchedSkills={matched} />
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            <div className="flex flex-col items-center rounded-xl bg-neutral-50/70 px-6 pb-14 pt-12 text-center">
              <EmptyJobsArt variant={isFiltered ? "search" : "empty"} />
              <p className="mt-6 text-[17px] font-semibold tracking-[-0.015em] text-neutral-900">
                {isFiltered ? "Nothing matches that search yet" : "No open jobs right now"}
              </p>
              <p className="mt-1.5 max-w-sm text-[14px] leading-6 text-neutral-500">
                {isFiltered ? "Try fewer words, or clear a filter." : "New roles are added regularly, so check back soon."}
              </p>
              {isFiltered ? (
                <Link
                  href="/dashboard"
                  className="mt-5 rounded-lg bg-surface px-4 py-2 text-[13px] font-medium text-neutral-800 ring-1 ring-inset ring-neutral-200 hover:bg-neutral-50"
                >
                  Clear search
                </Link>
              ) : null}
            </div>

            {fallbackFeed.length ? (
              <div>
                <h2 className="font-heading text-[15px] font-semibold text-neutral-900">Recently posted</h2>
                <div className="mt-2 divide-y divide-neutral-200/80">
                  {fallbackFeed.map(({ job, matched }) => (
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

      <aside className="space-y-6 lg:pt-1">
        <div className="hidden rounded-xl p-5 ring-1 ring-neutral-200/80 lg:block">
          <p className="mb-4 font-heading text-[14px] font-semibold text-neutral-900">Filter jobs</p>
          <JobFilters counts={counts} mode="desktop" />
        </div>

        <div className="rounded-xl p-5 ring-1 ring-neutral-200/80">
          <div className="flex items-center gap-3">
            <UserAvatar seed={user.email || fullName} imageUrl={avatarUrl} size={48} />
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-neutral-900">{fullName}</p>
              <p className="truncate text-[13px] text-neutral-500">{title || "Add a professional title"}</p>
            </div>
          </div>

          {skills.length ? (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {skills.slice(0, 8).map((skill) => (
                <span key={skill} className="rounded-md bg-neutral-100 px-2.5 py-1 text-[12px] font-medium text-neutral-700">
                  {skill}
                </span>
              ))}
              {skills.length > 8 ? (
                <span className="px-1 py-1 text-[12px] text-neutral-500">+{skills.length - 8} more</span>
              ) : null}
            </div>
          ) : (
            <p className="mt-4 text-[13px] leading-5 text-neutral-500">Add skills to your profile to get matched with the right jobs.</p>
          )}

          <div className="mt-5 border-t border-neutral-100 pt-4">
            <div className="flex items-center justify-between text-[13px]">
              <span className="font-medium text-neutral-800">Your profile is {strength.percent}% complete</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-neutral-100" role="progressbar" aria-valuenow={strength.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completeness">
              <div className="h-full rounded-full bg-brand" style={{ width: `${strength.percent}%` }} />
            </div>
            <p className="mt-2 text-[13px] leading-5 text-neutral-600">
              {strength.missing.length ? (
                <>
                  Next step:{" "}
                  <Link href="/dashboard/settings" className="font-medium text-brand hover:underline">
                    {strength.missing[0]}
                  </Link>
                </>
              ) : (
                "All set. Employers can find you easily."
              )}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-neutral-100 pt-4 text-center">
            <Link href="/dashboard/applications" className="rounded-lg px-2 py-2 transition-colors hover:bg-neutral-50">
              <span className="block text-[18px] font-semibold tabular-nums text-neutral-900">{appliedJobIds.size}</span>
              <span className="text-[12px] text-neutral-500">Applications</span>
            </Link>
            <Link href="/dashboard/settings" className="flex flex-col items-center justify-center rounded-lg px-2 py-2 text-[13px] font-medium text-brand transition-colors hover:bg-neutral-50">
              Edit profile
            </Link>
          </div>
        </div>

        <div className="rounded-xl p-5 ring-1 ring-neutral-200/80">
          <p className="font-heading text-[14px] font-semibold text-neutral-900">Need a hand with your CV?</p>
          <p className="mt-1 text-[13px] leading-5 text-neutral-600">
            We can help you organise it around your best achievements.
          </p>
          <div className="mt-3 flex">
            <AICVArranger
              initialProfile={profile}
              label="Tidy up my CV"
              triggerClassName="inline-flex w-full justify-center items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-[13px] font-medium text-brand-fg hover:bg-brand-hover transition-colors"
            />
          </div>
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
        "border-b-2 pb-3 text-[14px] transition-colors",
        active ? "border-brand font-medium text-neutral-900" : "border-transparent text-neutral-500 hover:text-neutral-900",
      )}
    >
      {children}
    </Link>
  );
}
