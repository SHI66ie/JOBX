import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";
import { Logo } from "@/components/brand/logo";
import { SocialLinks } from "@/components/brand/social-links";
import WaitlistForm from "./WaitlistForm";

export const metadata: Metadata = {
  title: "Join the waitlist",
  description: `Join the ${APP_NAME} waitlist for jobseekers and be the first to know when early access opens.`,
};

const BENEFITS = [
  {
    kicker: "PRIORITY",
    title: "First in when doors open",
    body: "We let jobseekers on the list in before public sign-up. You get your account and profile set up while everyone else waits.",
  },
  {
    kicker: "VISIBILITY",
    title: "A first look at open roles",
    body: "See new roles early, so you can apply while a posting is still fresh.",
  },
  {
    kicker: "AI TOOLS",
    title: "Free access to AI tools",
    body: "Use the AI CV Arranger, mock interview practice, tailored pitches and salary advice at no cost.",
  },
  {
    kicker: "QUIET",
    title: "One email at launch",
    body: "No drip campaigns. We email you when early access opens, and that is it.",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Join the list",
    body: "Enter your email. It takes about ten seconds.",
  },
  {
    n: "02",
    title: "We email you at launch",
    body: "When early access opens for jobseekers, you get one email with your invite link. Nothing else, unless you ask.",
  },
  {
    n: "03",
    title: "Set up and go",
    body: "Create your account, finish your profile, and start applying to roles.",
  },
];

const FAQS = [
  {
    q: "What is the waitlist for?",
    a: `Early access to ${APP_NAME} for jobseekers. We open accounts to people on the list first, before public sign-up.`,
  },
  {
    q: "Who can join the waitlist?",
    a: "The waitlist is only for jobseekers. Employers can create an account now and post roles right away.",
  },
  {
    q: "How much does it cost to join?",
    a: "Nothing. Joining the list is free, and there is no payment step.",
  },
  {
    q: "How many emails will I get?",
    a: "One, at launch. We only use your address to tell you when early access opens.",
  },
  {
    q: "Do I need to join the waitlist to sign up?",
    a: "No. You can register now as a jobseeker. The waitlist is for people who want to be first when early access opens.",
  },
  {
    q: "What happens to my email?",
    a: "We store it to send your launch email. We do not sell it or share it. See the Privacy Policy for details.",
  },
  {
    q: "Can I leave the list?",
    a: "Yes. Reply to the launch email, or contact us, and we will remove your address.",
  },
];

export default function WaitlistPage() {
  return (
    <div className="min-h-screen bg-white text-[#111111]">
      <nav className="sticky top-0 z-50 border-b border-white/10 bg-[#01224F]">
        <div className="mx-auto flex h-[68px] max-w-[1120px] items-center justify-between px-7">
          <Link href="/" className="text-white">
            <Logo variant="lockup" tone="white" className="h-10" markClassName="h-8 w-8" />
          </Link>
          <div className="hidden items-center gap-8 md:flex">
            <a href="#benefits" className="text-[14.5px] font-medium text-white/70 transition hover:text-white">
              Why join
            </a>
            <a href="#how" className="text-[14.5px] font-medium text-white/70 transition hover:text-white">
              How it works
            </a>
            <a href="#faq" className="text-[14.5px] font-medium text-white/70 transition hover:text-white">
              FAQ
            </a>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="rounded-lg border border-white/20 px-5 py-2.5 text-[14.5px] font-medium text-white/80 transition hover:border-white hover:text-white"
            >
              Back to home
            </Link>
          </div>
        </div>
      </nav>

      <main>
        <section id="join" className="bg-[#01224F] pb-[96px] pt-[72px] text-white">
          <div className="mx-auto grid max-w-[1120px] grid-cols-1 items-start gap-14 px-7 lg:grid-cols-[1.05fr_0.95fr]">
            <div>
              <span className="inline-flex rounded-full bg-white/10 px-4 py-1.5 text-[12.5px] font-semibold uppercase tracking-[0.16em] text-white">
                Early access for jobseekers
              </span>
              <h1
                className="mt-6 text-[clamp(34px,5vw,56px)] font-bold leading-[1.06]"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                Be first in line
                <br />
                for {APP_NAME}.
              </h1>
              <p className="mt-6 max-w-[500px] text-[16.5px] leading-relaxed text-white/70">
                {APP_TAGLINE} Join the waitlist and we&apos;ll email you the moment early access opens
                for jobseekers looking for real work.
              </p>

              <ul className="mt-8 space-y-3 text-[14.5px] text-[#cfd7ea]">
                {[
                  "Priority access when verification opens",
                  "Free access to AI tools",
                  "Just one launch email",
                ].map((item) => (
                  <li key={item} className="flex items-center gap-3">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />
                    {item}
                  </li>
                ))}
              </ul>

              <div className="mt-10 grid max-w-[460px] grid-cols-3 gap-6 border-t border-white/15 pt-7">
                <div>
                  <strong className="block text-[22px] font-bold text-white">Free</strong>
                  <span className="text-[13px] text-white/65">To join</span>
                </div>
                <div>
                  <strong className="block text-[22px] font-bold text-white">1 email</strong>
                  <span className="text-[13px] text-white/65">At launch</span>
                </div>
                <div>
                  <strong className="block text-[22px] font-bold text-white">Jobseekers</strong>
                  <span className="text-[13px] text-white/65">Only</span>
                </div>
              </div>

              <div className="mt-10">
                <p className="mb-3 text-[12.5px] font-medium uppercase tracking-[0.16em] text-white/60">
                  Follow {APP_NAME}
                </p>
                <SocialLinks />
              </div>
            </div>

            <div
              id="form"
              className="rounded-2xl border border-white/15 bg-white p-8 text-[#111111] shadow-2xl shadow-black/20 sm:p-10"
            >
              <WaitlistForm />
            </div>
          </div>
        </section>

        <section id="benefits" className="bg-white py-24">
          <div className="mx-auto max-w-[1120px] px-7">
            <div className="max-w-[600px]">
              <span className="inline-flex rounded-full bg-[#01224F]/10 px-4 py-1.5 text-[12.5px] font-semibold uppercase tracking-wider text-[#01224F]">
                Why join early
              </span>
              <h2
                className="mt-5 text-[clamp(28px,3.6vw,40px)] font-bold leading-tight text-[#01224F]"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                A head start, and nothing to lose.
              </h2>
              <p className="mt-4 text-[16px] leading-relaxed text-[#111111]/70">
                The list is for jobseekers who want in before public sign-up. Here is what you get, and
                what you don&apos;t.
              </p>
            </div>
            <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2">
              {BENEFITS.map((item) => (
                <div
                  key={item.kicker}
                  className="rounded-2xl border border-[#01224F]/12 bg-[#f5f6fa] p-8"
                >
                  <div className="text-[12.5px] font-bold tracking-[0.14em] text-[#01224F]">
                    {item.kicker}
                  </div>
                  <h3 className="mt-2.5 text-[19px] font-semibold text-[#01224F]">{item.title}</h3>
                  <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#111111]/70">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="who" className="bg-[#01224F] py-24 text-white">
          <div className="mx-auto grid max-w-[1120px] grid-cols-1 items-center gap-12 px-7 lg:grid-cols-[1fr_0.9fr]">
            <div>
              <span className="inline-flex rounded-full bg-white/10 px-4 py-1.5 text-[12.5px] font-semibold uppercase tracking-wider text-white">
                Who it&apos;s for
              </span>
              <h2
                className="mt-5 text-[clamp(28px,3.6vw,40px)] font-bold leading-tight"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                Built for jobseekers.
              </h2>
              <p className="mt-4 max-w-[480px] text-[16px] leading-relaxed text-white/70">
                Find real, employer-posted roles in your field. Apply in minutes and talk to the person
                doing the hiring. You can already register today if you don&apos;t want to wait.
              </p>
              <ul className="mt-7 space-y-3 text-[14.5px] text-[#cfd7ea]">
                {[
                  "Build a profile that shows your track record",
                  "Apply directly to open roles, with no bidding wars",
                  "Get rated and grow your reputation over time",
                ].map((point) => (
                  <li key={point} className="flex items-center gap-3">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white p-10 text-[#111111]">
              <div className="mb-5 flex h-[52px] w-[52px] items-center justify-center rounded-[15px] bg-[#01224F] text-[20px] font-bold text-white">
                A
              </div>
              <h3 className="text-[23px] font-bold text-[#01224F]">I&apos;m looking for work</h3>
              <p className="mt-3 max-w-[380px] text-[14.5px] leading-relaxed text-[#111111]/70">
                Join the waitlist for early access, or create your applicant account now.
              </p>
              <Link
                href="/signup"
                className="mt-7 flex w-full items-center justify-center rounded-lg bg-[#01224F] py-3.5 text-[14.5px] font-semibold text-white transition hover:bg-[#01224F]/90"
              >
                Create an applicant account
              </Link>
            </div>
          </div>
        </section>

        <section id="how" className="bg-white py-24">
          <div className="mx-auto max-w-[1120px] px-7">
            <div className="max-w-[600px]">
              <span className="inline-flex rounded-full bg-[#01224F]/10 px-4 py-1.5 text-[12.5px] font-semibold uppercase tracking-wider text-[#01224F]">
                How it works
              </span>
              <h2
                className="mt-5 text-[clamp(28px,3.6vw,40px)] font-bold leading-tight text-[#01224F]"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                From email to account in three steps.
              </h2>
            </div>
            <ol className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
              {STEPS.map((step) => (
                <li key={step.n} className="rounded-2xl bg-[#01224F] p-8 text-white">
                  <div className="flex h-[38px] w-[38px] items-center justify-center rounded-[11px] bg-white/10 text-[14px] font-bold text-white">
                    {step.n}
                  </div>
                  <h3 className="mt-5 text-[19px] font-semibold text-white">{step.title}</h3>
                  <p className="mt-2.5 text-[14.5px] leading-relaxed text-white/70">{step.body}</p>
                </li>
              ))}
            </ol>
            <p className="mt-8 text-[14px] text-[#111111]/60">
              Already sure?{" "}
              <Link href="/signup" className="font-semibold text-[#01224F] underline underline-offset-4">
                Register as a jobseeker
              </Link>{" "}
              now.
            </p>
          </div>
        </section>

        <section id="faq" className="bg-[#f5f6fa] py-24">
          <div className="mx-auto grid max-w-[1120px] grid-cols-1 gap-12 px-7 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <span className="inline-flex rounded-full bg-[#01224F]/10 px-4 py-1.5 text-[12.5px] font-semibold uppercase tracking-wider text-[#01224F]">
                FAQ
              </span>
              <h2
                className="mt-5 text-[clamp(28px,3.6vw,40px)] font-bold leading-tight text-[#01224F]"
                style={{ fontFamily: "var(--font-heading)" }}
              >
                Questions, answered.
              </h2>
              <p className="mt-4 text-[15.5px] leading-relaxed text-[#111111]/70">
                Still unsure about something? Reach out on our social channels or read the{" "}
                <Link href="/privacy" className="font-semibold text-[#01224F] underline underline-offset-4">
                  Privacy Policy
                </Link>
                .
              </p>
            </div>
            <div className="space-y-3">
              {FAQS.map((item) => (
                <details
                  key={item.q}
                  className="group rounded-xl border border-[#01224F]/12 bg-white px-6 py-5"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15.5px] font-semibold text-[#01224F] marker:content-none">
                    {item.q}
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#01224F]/15 text-[15px] text-[#01224F] transition group-open:rotate-45"
                    >
                      +
                    </span>
                  </summary>
                  <p className="mt-3 text-[14.5px] leading-relaxed text-[#111111]/70">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-[#01224F] py-24 text-center text-white">
          <div className="mx-auto max-w-[640px] px-7">
            <h2
              className="text-[clamp(28px,4vw,44px)] font-bold leading-tight"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              Get your spot before doors open.
            </h2>
            <p className="mx-auto mt-4 max-w-[480px] text-[16px] leading-relaxed text-white/70">
              One email address, one launch email, and a head start for jobseekers.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <a
                href="#join"
                className="rounded-lg bg-white px-6 py-3.5 text-[15px] font-semibold text-[#01224F] transition hover:bg-white/90"
              >
                Join the waitlist
              </a>
              <Link
                href="/"
                className="rounded-lg border border-white/30 px-6 py-3.5 text-[15px] font-semibold text-white transition hover:border-white hover:bg-white/5"
              >
                Back to home
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white py-10">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-4 px-7 text-[12.5px] text-[#111111]/60">
          <span>
            © {new Date().getFullYear()} {APP_NAME}. {APP_TAGLINE}
          </span>
          <div className="flex flex-wrap gap-6">
            <Link href="/privacy" className="hover:text-[#01224F]">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-[#01224F]">
              Terms of Service
            </Link>
            <Link href="/cookies" className="hover:text-[#01224F]">
              Cookie Policy
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
