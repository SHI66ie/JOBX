import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import {
  FREE_AI_DAILY_LIMIT,
  PREMIUM_PRICE_NGN,
  countAiUsageToday,
  getPremiumStatus,
} from "@/lib/premium";
import { paystackConfigured } from "@/lib/paystack";
import { PremiumActions } from "./PremiumActions";

export const metadata: Metadata = {
  title: "Premium",
};

export const dynamic = "force-dynamic";

function formatNaira(amount: number): string {
  return `₦${amount.toLocaleString("en-NG")}`;
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" });
}

export default async function PremiumPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const params = await searchParams;
  const status = await getPremiumStatus(user.id);
  const usedToday = await countAiUsageToday(user.id);
  const configured = paystackConfigured();
  const periodEnd = formatDate(status.currentPeriodEnd);

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-8 sm:px-6 lg:px-8 lg:pt-12">
      <header>
        <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-brand">JOMP Premium</p>
        <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.025em] text-neutral-900">
          Do more with your job search.
        </h1>
        <p className="mt-2 max-w-xl text-[14.5px] leading-6 text-neutral-600">
          One simple monthly plan for candidates. Cancel renewal at any time.
        </p>
      </header>

      {params.status === "success" ? (
        <div className="mt-6 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-[13.5px] text-green-800">
          Payment received. Your Premium plan is active.
        </div>
      ) : null}
      {params.status === "failed" ? (
        <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] text-red-700">
          We could not confirm your payment. If Paystack charged you, Premium will turn on when the
          payment is confirmed. Contact support if it does not.
        </div>
      ) : null}

      <section className="mt-8 rounded-2xl border border-neutral-200/80 bg-surface p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-[18px] font-semibold text-neutral-900">Premium</h2>
            <p className="mt-1 text-[13.5px] text-neutral-600">For candidates who want an edge.</p>
          </div>
          <div className="text-right">
            <p className="text-[28px] font-semibold tracking-tight text-neutral-900">
              {formatNaira(PREMIUM_PRICE_NGN)}
            </p>
            <p className="text-[12.5px] text-neutral-500">per month</p>
          </div>
        </div>

        <ul className="mt-6 space-y-3 text-[14px] leading-6 text-neutral-700">
          <li className="flex gap-2.5">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
            <span>
              <strong className="font-semibold text-neutral-900">Unlimited AI tools.</strong> Free
              accounts get {FREE_AI_DAILY_LIMIT} AI actions per day. Premium removes the daily limit.
            </span>
          </li>
          <li className="flex gap-2.5">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
            <span>
              <strong className="font-semibold text-neutral-900">Clean CV downloads.</strong> Save
              and download your AI-built CV as a PDF with no JOMP watermark.
            </span>
          </li>
          <li className="flex gap-2.5">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
            <span>
              <strong className="font-semibold text-neutral-900">Same account, same profile.</strong>{" "}
              Everything you already have stays as it is.
            </span>
          </li>
        </ul>

        {status.active ? (
          <div className="mt-6 rounded-xl border border-brand/20 bg-brand/[0.04] p-4">
            <p className="text-[13.5px] font-semibold text-brand">Premium is active</p>
            <p className="mt-1 text-[13px] text-neutral-700">
              {status.cancelAtPeriodEnd
                ? periodEnd
                  ? `Your plan ends on ${periodEnd}.`
                  : "Your plan will not renew."
                : periodEnd
                  ? `Renews on ${periodEnd}.`
                  : "Your plan renews monthly."}
            </p>
            {typeof usedToday === "number" ? (
              <p className="mt-1 text-[12.5px] text-neutral-500">AI actions used today: {usedToday}</p>
            ) : null}
          </div>
        ) : (
          <div className="mt-6 rounded-xl border border-neutral-200/80 bg-neutral-50/60 p-4">
            <p className="text-[13.5px] font-semibold text-neutral-900">Free plan</p>
            <p className="mt-1 text-[13px] text-neutral-700">
              {typeof usedToday === "number"
                ? `${usedToday} of ${FREE_AI_DAILY_LIMIT} AI actions used today.`
                : `${FREE_AI_DAILY_LIMIT} AI actions per day.`}{" "}
              CV downloads include the JOMP watermark.
            </p>
          </div>
        )}

        <PremiumActions
          active={status.active}
          cancelAtPeriodEnd={status.cancelAtPeriodEnd}
          configured={configured}
        />
      </section>

      <p className="mt-6 text-[13px] text-neutral-500">
        <Link
          href="/dashboard"
          className="font-medium text-brand underline decoration-brand/30 underline-offset-4 hover:decoration-brand"
        >
          Back to jobs
        </Link>
      </p>
    </div>
  );
}
