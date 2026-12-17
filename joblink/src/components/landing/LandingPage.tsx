"use client";

import Link from "next/link";
import { Suspense, useEffect } from "react";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";
import { Logo } from "@/components/brand/logo";
import { SocialLinks } from "@/components/brand/social-links";
import WelcomeOnboarding from "./WelcomeOnboarding";
import type { LandingStats } from "@/lib/landing-stats";

const numberFormat = new Intl.NumberFormat("en-US");

function niceChartMax(value: number): number {
  if (value <= 4) return 4;
  const rawStep = value / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  return step * 4;
}

function formatAxisNumber(value: number): string {
  if (value >= 1_000_000) {
    const n = value / 1_000_000;
    return `${Number.isInteger(n) ? n : n.toFixed(1)}m`;
  }
  if (value >= 1_000) {
    const n = value / 1_000;
    return `${Number.isInteger(n) ? n : n.toFixed(1)}k`;
  }
  return String(value);
}

export default function LandingPage({ stats }: { stats: LandingStats | null }) {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll(".jomp-landing .reveal"));
    if (!els.length) return;
    const show = (el: Element) => {
      el.classList.remove("reveal-pending");
      el.classList.add("in");
    };
    if (typeof IntersectionObserver === "undefined") {
      els.forEach(show);
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          show(e.target);
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.05, rootMargin: "0px 0px -4% 0px" });
    els.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top <= window.innerHeight && rect.bottom > 0) {
        show(el);
      } else {
        el.classList.add("reveal-pending");
        io.observe(el);
      }
    });
    const fallback = window.setTimeout(() => els.forEach(show), 800);
    return () => {
      io.disconnect();
      window.clearTimeout(fallback);
    };
  }, []);

  const peopleTotal = stats ? stats.candidates + stats.employers : 0;
  const applicantPct = peopleTotal > 0 ? Math.round(((stats?.candidates ?? 0) / peopleTotal) * 100) : 0;
  const employerPct = peopleTotal > 0 ? 100 - applicantPct : 0;

  const history = stats?.history ?? [];
  const chartMax = niceChartMax(
    Math.max(0, ...history.map((point) => point.applicants), ...history.map((point) => point.hires)),
  );
  const chartLeft = 52;
  const chartRight = 620;
  const chartTop = 20;
  const chartBottom = 250;
  const chartSpan = chartRight - chartLeft;
  const chartHeight = chartBottom - chartTop;
  const pointX = (index: number) =>
    history.length <= 1 ? chartLeft : chartLeft + (index * chartSpan) / (history.length - 1);
  const pointY = (value: number) => chartBottom - (value / chartMax) * chartHeight;
  const applicantPoints = history.map((point, index) => [pointX(index), pointY(point.applicants)] as const);
  const hirePoints = history.map((point, index) => [pointX(index), pointY(point.hires)] as const);
  const linePath = (points: readonly (readonly [number, number])[]) =>
    points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const areaPath = (points: readonly (readonly [number, number])[]) =>
    points.length === 0
      ? ""
      : `${linePath(points)} L${points[points.length - 1][0].toFixed(1)},${chartBottom} L${points[0][0].toFixed(1)},${chartBottom} Z`;
  const chartTicks = [0, 1, 2, 3, 4].map((index) => (chartMax / 4) * index);
  const lastMonthLabel = history[history.length - 1]?.label ?? "now";

  return (
    <div className="jomp-landing min-h-screen bg-white text-[#111111]">
      <Suspense fallback={null}>
        <WelcomeOnboarding />
      </Suspense>
      <nav className="sticky top-0 z-50 border-b border-white/10 bg-[#01224F]">
        <div className="mx-auto flex h-[68px] max-w-[1120px] items-center justify-between px-7">
          <Link href="/" className="text-white">
            <Logo variant="lockup" tone="white" className="h-10" markClassName="h-8 w-8" />
          </Link>
          <div className="hidden items-center gap-8 md:flex">
            <a href="#employers" className="text-[14.5px] font-medium text-white/70 hover:text-white">For employers</a>
            <a href="#connection" className="text-[14.5px] font-medium text-white/70 hover:text-white">How it works</a>
            <a href="#register" className="text-[14.5px] font-medium text-white/70 hover:text-white">Get started</a>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/waitlist" className="hidden rounded-lg border border-white/20 px-5 py-2.5 text-[14.5px] font-medium text-white/80 transition hover:border-white hover:text-white sm:inline-block">Join the waitlist</Link>
            <Link href="/login" className="rounded-lg px-4 py-2.5 text-[14.5px] font-medium text-white/80 transition hover:text-white">Log in</Link>
            <Link href="/signup" className="rounded-lg bg-white px-5 py-2.5 text-[14.5px] font-semibold text-[#01224F] transition hover:bg-white/90">Create account</Link>
          </div>
        </div>
      </nav>
      <header className="bg-[#01224F] pb-24 pt-20 sm:pt-28">
        <div className="mx-auto max-w-[1120px] px-7">
          <p className="text-[13px] font-medium uppercase tracking-[0.18em] text-white/60">{APP_TAGLINE}</p>
          <h1 className="mt-6 max-w-[760px] text-[clamp(36px,5.6vw,60px)] font-bold leading-[1.08] text-white" style={{ fontFamily: "var(--font-heading)" }}>
            Good work starts with a real conversation.
          </h1>
          <p className="mt-6 max-w-[560px] text-[17.5px] leading-[1.7] text-white/75">
            {APP_NAME} puts people and employers in direct contact. Browse roles that are actually open, apply in a few minutes, and hear back from the person doing the hiring.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-3">
            <Link href="/signup" className="rounded-lg bg-white px-6 py-3.5 text-[15px] font-semibold text-[#01224F] transition hover:bg-white/90">Find a job</Link>
            <Link href="/signup?role=employer" className="rounded-lg border border-white/30 px-6 py-3.5 text-[15px] font-semibold text-white transition hover:border-white hover:bg-white/5">Hire talent</Link>
            <Link href="/waitlist" className="px-3 py-3.5 text-[15px] font-medium text-white/75 underline-offset-4 transition hover:text-white hover:underline">Join the waitlist</Link>
          </div>
          <ul className="mt-14 flex max-w-[640px] flex-wrap gap-x-8 gap-y-3 border-t border-white/15 pt-7 text-[14.5px] text-white/75">
            <li>Free to join</li>
            <li>Apply directly to employers</li>
            <li>Track every application</li>
          </ul>
        </div>
      </header>
      <section id="employers" className="bg-white py-24">
        <div className="mx-auto grid max-w-[1120px] grid-cols-1 items-center gap-14 px-7 lg:grid-cols-2">
          <div className="reveal">
            <span className="inline-flex rounded-md bg-[#01224F]/10 px-3 py-1 text-[12.5px] font-semibold uppercase tracking-wider text-[#01224F]">For employers</span>
            <h2 className="mt-5 max-w-[520px] text-[clamp(28px,4vw,42px)] font-bold leading-tight text-[#01224F]" style={{ fontFamily: "var(--font-heading)" }}>Meet people who are ready to do the work.</h2>
            <p className="mt-5 max-w-[480px] text-[16.5px] leading-relaxed text-[#111111]/70">Post a role once. Read each applicant’s profile and CV, and keep track of where everyone is in your hiring process.</p>
            <div className="mt-8 flex flex-col gap-5">
              {[
                ["01", "Clear profiles", "See skills, experience and CV in one place before you decide."],
                ["02", "Post once", "Your role goes live for job seekers to find and apply to."],
                ["03", "Track every applicant", "Move people from new to interview to hired, no spreadsheet needed."],
              ].map(([n, title, body]) => (
                <div key={n} className="flex gap-3.5">
                  <div className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-[#01224F] text-[14px] font-bold text-white">{n}</div>
                  <div>
                    <h4 className="text-[15.5px] font-semibold text-[#01224F]">{title}</h4>
                    <p className="mt-1 text-[14.5px] leading-relaxed text-[#111111]/70">{body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="reveal relative min-h-[380px] overflow-hidden rounded-xl bg-[#01224F] p-8 text-white">
            <p className="mb-5 text-[12.5px] font-medium uppercase tracking-[0.16em] text-white/60">Example listings</p>
            {[
              { name: "Product Designer", meta: "Abuja · Full-time", rate: "Example" },
              { name: "Backend Engineer", meta: "Remote · Contract", rate: "Example" },
              { name: "Content Strategist", meta: "Lagos · Part-time", rate: "Example" },
            ].map((card) => (
              <div key={card.name} className="mb-3.5 flex items-center gap-3.5 rounded-xl border border-white/10 bg-[#001c40] px-5 py-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[14px] font-semibold text-white">{card.name.split(" ").map((w) => w[0]).join("")}</div>
                <div>
                  <h5 className="text-[14.5px] font-semibold text-white">{card.name}</h5>
                  <span className="text-[12.5px] text-white/60">{card.meta}</span>
                </div>
                <div className="ml-auto rounded-md border border-white/20 px-3 py-1 text-[12px] font-medium text-white/80">{card.rate}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section id="connection" className="relative overflow-hidden bg-[#01224F] py-28 text-center text-white">
        <div className="relative z-10 mx-auto max-w-[1120px] px-7">
          <span className="reveal inline-flex rounded-md bg-white/10 px-3 py-1 text-[12.5px] font-semibold uppercase tracking-wider text-white">How it works</span>
          <h2 className="reveal mx-auto mt-5 max-w-[680px] text-[clamp(28px,4vw,44px)] font-bold" style={{ fontFamily: "var(--font-heading)" }}>Find a role, apply, and know where you stand.</h2>
          <p className="reveal mx-auto mt-5 max-w-[560px] text-[16.5px] leading-relaxed text-white/70">Everything happens in one place, so you never have to wonder what happened to your application.</p>
          <div className="mt-16 grid grid-cols-1 gap-6 text-left md:grid-cols-3">
            {[
              ["Step 1", "Set up your profile", "Add your title, skills and CV once. Employers see the same profile every time you apply."],
              ["Step 2", "Browse open roles", "Search by keyword or job type, and see which roles fit the skills on your profile."],
              ["Step 3", "Apply and follow up", "Send your application in a few minutes and track its status from your dashboard."],
            ].map(([kicker, title, body]) => (
              <div key={kicker} className="reveal rounded-xl border border-white/10 bg-white/5 p-6">
                <div className="text-[13px] font-semibold text-white/60">{kicker}</div>
                <h4 className="mt-2.5 text-[17px] font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>{title}</h4>
                <p className="mt-2 text-[14.5px] leading-relaxed text-white/70">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      {stats ? (
        <section id="stats" className="bg-white py-24">
          <div className="mx-auto max-w-[1120px] px-7">
            <div className="reveal max-w-[620px]">
              <span className="inline-flex rounded-md bg-[#01224F]/10 px-3 py-1 text-[12.5px] font-semibold uppercase tracking-wider text-[#01224F]">Platform stats</span>
              <h2 className="mt-5 text-[clamp(28px,4vw,42px)] font-bold leading-tight text-[#01224F]" style={{ fontFamily: "var(--font-heading)" }}>{APP_NAME} by the numbers</h2>
              <p className="mt-5 text-[16.5px] leading-relaxed text-[#111111]/70">A live look at who is on the platform, how the mix is split, and how many applicants go on to get hired.</p>
            </div>
            <div className="mt-10 grid grid-cols-1 items-stretch gap-7 lg:grid-cols-[0.85fr_1.15fr]">
              <div className="reveal rounded-xl bg-[#01224F] p-9 text-white">
                <span className="text-[13px] font-semibold uppercase tracking-[0.22em] text-white/70">Platform mix</span>
                <h3 className="mt-2.5 text-[20px] font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>Applicants vs Employers</h3>
                <div className="my-8 flex justify-center">
                  <div
                    className="flex h-[190px] w-[190px] shrink-0 items-center justify-center rounded-full"
                    style={{ background: `conic-gradient(#ffffff 0% ${applicantPct}%, rgba(255,255,255,0.28) ${applicantPct}% 100%)` }}
                  >
                    <div className="flex h-[120px] w-[120px] flex-col items-center justify-center rounded-full bg-[#01224F]">
                      <strong className="text-[26px] font-bold text-white">{applicantPct}%</strong>
                      <span className="mt-1 text-xs text-white/65">Applicants</span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-2.5 text-[14px] text-white/80">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-white" />
                    <span>Applicants</span>
                    <span className="ml-auto font-bold text-white">
                      {applicantPct}% <span className="font-normal text-white/70">({numberFormat.format(stats.candidates)})</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 text-[14px] text-white/80">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-white/60" />
                    <span>Employers</span>
                    <span className="ml-auto font-bold text-white">
                      {employerPct}% <span className="font-normal text-white/70">({numberFormat.format(stats.employers)})</span>
                    </span>
                  </div>
                </div>
              </div>
              <div className="reveal rounded-xl bg-[#01224F] p-9 text-white">
                <span className="text-[13px] font-semibold uppercase tracking-[0.22em] text-white/70">Growth index</span>
                <h3 className="mt-2.5 text-[20px] font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>Applicants & Hires</h3>
                <svg
                  className="mt-7 block h-auto w-full"
                  viewBox="0 0 640 280"
                  preserveAspectRatio="xMidYMid meet"
                  role="img"
                  aria-label={`Monthly applicants and hires for the last 6 months. ${numberFormat.format(stats.candidates)} applicants and ${numberFormat.format(stats.hires)} hires in total.`}
                >
                  <g stroke="rgba(255,255,255,0.1)" strokeWidth="1">
                    {chartTicks.map((_, index) => {
                      const y = chartBottom - (index / 4) * chartHeight;
                      return <line key={index} x1={chartLeft} y1={y} x2={chartRight} y2={y} />;
                    })}
                  </g>
                  <g fill="rgba(255,255,255,0.65)" fontSize="11" fontFamily="var(--font-sans), sans-serif" textAnchor="end">
                    {chartTicks.map((tick, index) => (
                      <text key={index} x={chartLeft - 10} y={chartBottom - (index / 4) * chartHeight + 4}>
                        {formatAxisNumber(Math.round(tick))}
                      </text>
                    ))}
                  </g>
                  <g fill="rgba(255,255,255,0.65)" fontSize="11" fontFamily="var(--font-sans), sans-serif" textAnchor="middle">
                    {history.map((point, index) => (
                      <text key={point.label} x={pointX(index)} y="270">
                        {point.label}
                      </text>
                    ))}
                  </g>
                  <defs>
                    <linearGradient id="applicantFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" />
                      <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                    </linearGradient>
                    <linearGradient id="hireFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="0.2" />
                      <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={areaPath(applicantPoints)} fill="url(#applicantFill)" />
                  <path d={linePath(applicantPoints)} fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d={areaPath(hirePoints)} fill="url(#hireFill)" />
                  <path d={linePath(hirePoints)} fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  <g fill="#ffffff">
                    {applicantPoints.map(([x, y], index) => (
                      <circle key={index} cx={x} cy={y} r="4" />
                    ))}
                  </g>
                  <g fill="rgba(255,255,255,0.6)">
                    {hirePoints.map(([x, y], index) => (
                      <circle key={index} cx={x} cy={y} r="4" />
                    ))}
                  </g>
                </svg>
                <div className="mt-5 flex flex-wrap gap-6">
                  <div className="flex items-center gap-2.5 text-[14px] text-white/80"><span className="h-2.5 w-2.5 rounded-full bg-white" />Applicants</div>
                  <div className="flex items-center gap-2.5 text-[14px] text-white/80"><span className="h-2.5 w-2.5 rounded-full bg-white/60" />Hires</div>
                </div>
                <p className="mt-5 border-t border-white/10 pt-4 text-[13.5px] leading-relaxed text-white/70">By {lastMonthLabel}, <strong className="text-white">{numberFormat.format(stats.applications)}</strong> applications had been sent across {numberFormat.format(stats.openJobs)} open roles on {APP_NAME}.</p>
              </div>
            </div>
          </div>
        </section>
      ) : null}
      <section id="register" className="bg-[#f5f6fa] py-28">
        <div className="mx-auto max-w-[1120px] px-7">
          <div className="reveal mx-auto max-w-[600px] text-center">
            <span className="text-[13px] font-semibold uppercase tracking-[0.2em] text-[#01224F]">Get started</span>
            <h2 className="mt-4 text-[clamp(28px,4vw,42px)] font-bold text-[#01224F]" style={{ fontFamily: "var(--font-heading)" }}>Register as an applicant or an employer.</h2>
            <p className="mt-4 text-[16px] leading-relaxed text-[#111111]/70">Pick the option that fits you and set up your account in a few minutes.</p>
          </div>
          <div className="mt-14 grid grid-cols-1 gap-7 md:grid-cols-2">
            <div className="reveal rounded-xl border border-white/15 bg-[#01224F] p-10 text-white">
              <div className="mb-5 flex h-[52px] w-[52px] items-center justify-center rounded-lg bg-white/10 text-[20px] font-bold text-white">A</div>
              <h3 className="text-[23px] font-bold">I&apos;m an applicant</h3>
              <p className="mt-3 max-w-[340px] text-[14.5px] leading-relaxed text-white/70">Find open roles that fit your skills and apply in a few minutes.</p>
              <ul className="mt-6 space-y-2.5 text-[13.5px] text-[#cfd7ea]">
                <li className="flex items-center gap-2.5"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />Build a profile with your skills and CV</li>
                <li className="flex items-center gap-2.5"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />Apply directly to employers</li>
                <li className="flex items-center gap-2.5"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />Track every application in one place</li>
              </ul>
              <Link href="/signup" className="mt-7 flex w-full items-center justify-center rounded-lg bg-white py-3.5 text-[14.5px] font-semibold text-[#01224F]">Register as an applicant</Link>
            </div>
            <div className="reveal rounded-xl border border-[#01224F]/15 bg-white p-10 text-[#111111]">
              <div className="mb-5 flex h-[52px] w-[52px] items-center justify-center rounded-lg bg-[#01224F] text-[20px] font-bold text-white">E</div>
              <h3 className="text-[23px] font-bold text-[#01224F]">I&apos;m an employer</h3>
              <p className="mt-3 max-w-[340px] text-[14.5px] leading-relaxed text-[#111111]/70">Post a role and review the people who apply.</p>
              <ul className="mt-6 space-y-2.5 text-[13.5px] text-[#111111]/80">
                <li className="flex items-center gap-2.5"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#01224F]" />Post a job in a few minutes</li>
                <li className="flex items-center gap-2.5"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#01224F]" />See each applicant’s profile and CV</li>
                <li className="flex items-center gap-2.5"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#01224F]" />Move candidates through your hiring stages</li>
              </ul>
              <Link href="/signup?role=employer" className="mt-7 flex w-full items-center justify-center rounded-lg bg-[#01224F] py-3.5 text-[14.5px] font-semibold text-white">Register as an employer</Link>
            </div>
          </div>
        </div>
      </section>
      <footer className="bg-[#01224F] px-7 pb-8 pt-12 text-white/70">
        <div className="mx-auto max-w-[1120px]">
          <div className="flex flex-wrap items-center justify-between gap-5 border-b border-white/10 pb-8">
            <Link href="/" className="text-white">
              <Logo variant="lockup" tone="white" markClassName="h-8 w-8" />
            </Link>
            <div className="flex flex-wrap gap-6 text-[13.5px]">
              <a href="#employers" className="hover:text-white">For employers</a>
              <a href="#connection" className="hover:text-white">How it works</a>
              <Link href="/signup" className="hover:text-white">Register</Link>
              <Link href="/waitlist" className="hover:text-white">Join the waitlist</Link>
              <Link href="/login" className="hover:text-white">Log in</Link>
            </div>
          </div>
          <div className="border-b border-white/10 py-6 text-[12.5px] text-white/70">
            <div className="mb-4">
              <span className="inline-block rounded-full bg-white/10 px-3 py-1 font-semibold uppercase tracking-[0.14em] text-white/90 text-[11px]">
                Legal
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-12 max-w-xl">
              <div className="space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">
                  Terms &amp; Conditions
                </p>
                <div className="flex flex-col gap-2">
                  <Link href="/terms" className="hover:text-white transition flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
                    <span>Candidate Terms of Service</span>
                  </Link>
                  <Link href="/employer-terms" className="hover:text-white transition flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
                    <span>Employer Terms &amp; Conditions</span>
                  </Link>
                </div>
              </div>
              <div className="space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">
                  Privacy &amp; Data
                </p>
                <div className="flex flex-col gap-2">
                  <Link href="/privacy" className="hover:text-white transition flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
                    <span>Privacy Policy</span>
                  </Link>
                  <Link href="/cookies" className="hover:text-white transition flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
                    <span>Cookie Policy &amp; Acceptable Use</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="mb-3 text-[12px] font-medium uppercase tracking-[0.16em] text-white/55">Follow @jomponline</p>
              <SocialLinks compact />
            </div>
            <div className="text-[12.5px]">
              <span>© {new Date().getFullYear()} {APP_NAME}. {APP_TAGLINE}</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
