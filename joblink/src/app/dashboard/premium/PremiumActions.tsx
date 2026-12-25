"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { actionCancelPremium, actionStartPremiumCheckout } from "@/app/actions/premium";

export function PremiumActions({
  active,
  cancelAtPeriodEnd,
  configured,
}: {
  active: boolean;
  cancelAtPeriodEnd: boolean;
  configured: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [isPending, startTransition] = useTransition();

  function upgrade() {
    setError("");
    startTransition(async () => {
      const result = await actionStartPremiumCheckout();
      if (result.error || !result.url) {
        setError(result.error || "Could not start checkout. Please try again.");
        return;
      }
      window.location.href = result.url;
    });
  }

  function cancel() {
    setError("");
    startTransition(async () => {
      const result = await actionCancelPremium();
      if (result.error) {
        setError(result.error);
        return;
      }
      setConfirming(false);
      router.refresh();
    });
  }

  return (
    <div className="mt-6">
      {error ? (
        <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">
          {error}
        </p>
      ) : null}

      {!active ? (
        <>
          <button
            type="button"
            onClick={upgrade}
            disabled={isPending || !configured}
            className="inline-flex items-center justify-center rounded-lg bg-brand px-5 py-3 text-[14px] font-semibold text-brand-fg transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            {isPending ? "Starting secure checkout..." : "Upgrade to Premium"}
          </button>
          {configured ? (
            <p className="mt-3 text-[12.5px] text-neutral-500">
              You will go to Paystack to pay with a card, bank transfer or USSD. Paystack handles your payment details.
            </p>
          ) : (
            <p className="mt-3 text-[12.5px] text-neutral-500">
              Checkout is not set up on this server yet.
            </p>
          )}
        </>
      ) : cancelAtPeriodEnd ? (
        <p className="text-[13px] text-neutral-600">
          Your plan will not renew. You keep Premium until the end of the current billing period.
        </p>
      ) : confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[13px] text-neutral-700">
            Stop renewing Premium? You keep access until the end of this billing period.
          </p>
          <button
            type="button"
            onClick={cancel}
            disabled={isPending}
            className="rounded-lg bg-red-600 px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-60"
          >
            {isPending ? "Cancelling..." : "Yes, cancel renewal"}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            disabled={isPending}
            className="rounded-lg border border-neutral-200 px-4 py-2 text-[13px] font-medium text-neutral-700 hover:bg-neutral-50"
          >
            Keep Premium
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={isPending}
          className="rounded-lg border border-neutral-200 px-4 py-2.5 text-[13px] font-medium text-neutral-700 hover:bg-neutral-50"
        >
          Cancel renewal
        </button>
      )}
    </div>
  );
}
