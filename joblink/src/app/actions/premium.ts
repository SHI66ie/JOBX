"use server";

import { headers } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  disablePaystackSubscription,
  initializePremiumTransaction,
  paystackConfigured,
} from "@/lib/paystack";
import { getPremiumStatus, markCancelAtPeriodEnd } from "@/lib/premium";

function siteBaseUrl(origin: string | null): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (origin) return origin.replace(/\/+$/, "");
  return "https://jomponline.com";
}

/** Creates a Paystack checkout for Premium and returns its hosted payment URL. */
export async function actionStartPremiumCheckout(): Promise<{ url?: string; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || !user.email) {
    return { error: "Please sign in again." };
  }

  if (!paystackConfigured()) {
    return { error: "Premium checkout is not set up on this server yet." };
  }

  const status = await getPremiumStatus(user.id);
  if (status.active) {
    return { error: "Your Premium plan is already active." };
  }
  if (!status.ready) {
    return { error: "Premium is not ready yet. Please try again shortly." };
  }

  const origin = (await headers()).get("origin");
  const base = siteBaseUrl(origin);
  const reference = `jomp-prem-${Date.now()}-${user.id.replace(/-/g, "").slice(0, 8)}`;

  const result = await initializePremiumTransaction({
    email: user.email,
    userId: user.id,
    reference,
    callbackUrl: `${base}/api/paystack/callback`,
  });

  const url = result.data?.authorization_url;
  if (!result.status || !url) {
    console.error("Paystack initialize failed:", result.message);
    return { error: "Could not start checkout with Paystack. Please try again." };
  }

  return { url };
}

/** Turns off renewal. The user keeps Premium until the end of the paid period. */
export async function actionCancelPremium(): Promise<{ ok?: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Please sign in again." };
  }

  const status = await getPremiumStatus(user.id);
  if (!status.active) {
    return { error: "You do not have an active Premium plan." };
  }
  if (status.cancelAtPeriodEnd) {
    return { error: "Your Premium plan is already set to end at the end of this billing period." };
  }
  if (!status.subscriptionCode) {
    return { error: "We could not find your Paystack subscription. Please contact support." };
  }

  const admin = await createAdminClient();
  const { data: row } = await admin
    .from("subscriptions")
    .select("paystack_email_token")
    .eq("user_id", user.id)
    .maybeSingle();
  const token = typeof row?.paystack_email_token === "string" ? row.paystack_email_token : "";
  if (!token) {
    return { error: "We could not find your Paystack subscription details. Please contact support." };
  }

  const result = await disablePaystackSubscription(status.subscriptionCode, token);
  if (!result.status) {
    console.error("Paystack subscription disable failed:", result.message);
    return { error: "Could not cancel the subscription with Paystack. Please try again." };
  }

  const updated = await markCancelAtPeriodEnd({
    userId: user.id,
    subscriptionCode: status.subscriptionCode,
    source: "user",
  });
  if (!updated.ok) {
    return { error: updated.error || "Could not update your Premium plan." };
  }

  return { ok: true };
}
