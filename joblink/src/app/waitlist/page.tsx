import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";
import { Logo } from "@/components/brand/logo";
import { SocialLinks } from "@/components/brand/social-links";
import WaitlistForm from "./WaitlistForm";

export const metadata: Metadata = {
  title: "Join the waitlist",
  description: `Join the ${APP_NAME} waitlist and be the first to know when early access opens for applicants and employers.`,
};

export default function WaitlistPage() {
  return (
    <div className="min-h-screen bg-white text-[#111111]">
      <nav className="border-b border-white/10 bg-[#01224F]">
        <div className="mx-auto flex h-[68px] max-w-[1120px] items-center justify-between px-7">
          <Link href="/" className="text-white">
            <Logo variant="lockup" tone="white" className="h-10" markClassName="h-8 w-8" />
          </Link>
          <Link
            href="/"
            className="rounded-xl border border-white/20 px-5 py-2.5 text-[14.5px] font-semibold text-white hover:border-white"
          >
            Back to home
          </Link>
        </div>
      </nav>

      <main className="relative overflow-hidden bg-[#01224F] pb-[110px] pt-[80px] text-white">
        <div className="relative z-10 mx-auto grid max-w-[1120px] grid-cols-1 items-start gap-14 px-7 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <span className="inline-flex rounded-full bg-white/10 px-4 py-1.5 text-[12.5px] font-semibold uppercase tracking-[0.16em] text-white">
              Early access
            </span>
            <h1
              className="mt-6 text-[clamp(34px,5vw,56px)] font-bold leading-[1.06]"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              Be first in line
              <br />
              for {APP_NAME}.
            </h1>
            <p className="mt-6 max-w-[480px] text-[16.5px] leading-relaxed text-white/70">
              {APP_TAGLINE} Join the waitlist and we&apos;ll email you the moment early access opens —
              for applicants looking for real work and employers ready to hire.
            </p>
            <ul className="mt-8 space-y-3 text-[14.5px] text-[#cfd7ea]">
              {[
                "Priority access when verification opens",
                "A first look at new roles and hiring tools",
                "No spam — just one launch email",
              ].map((item) => (
                <li key={item} className="flex items-center gap-3">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#2fd8d0]" />
                  {item}
                </li>
              ))}
            </ul>
            <div className="mt-12">
              <p className="mb-3 text-[12.5px] font-medium uppercase tracking-[0.16em] text-white/60">
                Follow {APP_NAME}
              </p>
              <SocialLinks />
            </div>
          </div>

          <div className="rounded-[26px] border border-white/15 bg-white p-8 text-[#111111] shadow-2xl shadow-black/20 sm:p-10">
            <WaitlistForm />
          </div>
        </div>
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
          </div>
        </div>
      </footer>
    </div>
  );
}
