import { createAdminClient } from "@/utils/supabase/admin";
import { logActivity } from "@/lib/admin-events";
import { PREMIUM_AMOUNT_KOBO, PREMIUM_PRICE_NGN, paystackPremiumPlanCode } from "@/lib/paystack";

export { PREMIUM_PRICE_NGN };

/** Number of AI tool calls a free candidate account can make per day. */
export const FREE_AI_DAILY_LIMIT = 10;
export const PREMIUM_PLAN = "premium";

export type PremiumStatus = {
  active: boolean;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  subscriptionCode: string | null;
  ready: boolean;
};

type SubscriptionRow = {
  status: string | null;
  cancel_at_period_end: boolean | null;
  current_period_end: string | null;
  paystack_subscription_code: string | null;
};

function hasServiceRole(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /relation .* does not exist/i.test(error.message ?? "") ||
    /could not find the table/i.test(error.message ?? "")
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parsePeriodEnd(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addOneMonth(from: Date): Date {
  const next = new Date(from.getTime());
  next.setUTCMonth(next.getUTCMonth() + 1);
  return next;
}

/** Midnight today in West Africa Time (UTC+1), as used for the daily AI limit. */
function startOfTodayWAT(): Date {
  const now = new Date();
  const watNow = new Date(now.getTime() + 60 * 60 * 1000);
  return new Date(Date.UTC(watNow.getUTCFullYear(), watNow.getUTCMonth(), watNow.getUTCDate()) - 60 * 60 * 1000);
}

/** Returns the JOMP user id stored in Paystack metadata, if any. */
export function metadataUserId(metadata: unknown): string | null {
  let value = metadata;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!isRecord(value)) return null;
  return asString(value.user_id);
}

// ---------------------------------------------------------------------------
// Read side
// ---------------------------------------------------------------------------

export async function getPremiumStatus(userId: string): Promise<PremiumStatus> {
  const empty: PremiumStatus = {
    active: false,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    subscriptionCode: null,
    ready: false,
  };
  if (!userId || !hasServiceRole()) return empty;

  try {
    const admin = await createAdminClient();
    const { data, error } = await admin
      .from("subscriptions")
      .select("status, cancel_at_period_end, current_period_end, paystack_subscription_code")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      if (!isMissingTable(error)) console.warn("Premium status read failed:", error.message);
      return empty;
    }

    const row = data as SubscriptionRow | null;
    if (!row) return { ...empty, ready: true };

    const periodEndMs = row.current_period_end ? Date.parse(row.current_period_end) : NaN;
    const periodOpen = Number.isNaN(periodEndMs) ? true : periodEndMs > Date.now();

    return {
      active: row.status === "active" && periodOpen,
      currentPeriodEnd: row.current_period_end,
      cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
      subscriptionCode: row.paystack_subscription_code,
      ready: true,
    };
  } catch (err) {
    console.warn("Premium status read failed:", err instanceof Error ? err.message : err);
    return empty;
  }
}

/** Successful AI calls today. Returns null when usage cannot be read (table missing or no keys). */
export async function countAiUsageToday(userId: string): Promise<number | null> {
  if (!userId || !hasServiceRole()) return null;

  try {
    const admin = await createAdminClient();
    const { count, error } = await admin
      .from("ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("status", "success")
      .gte("created_at", startOfTodayWAT().toISOString());

    if (error) {
      if (!isMissingTable(error)) console.warn("AI usage count failed:", error.message);
      return null;
    }
    return count ?? 0;
  } catch (err) {
    console.warn("AI usage count failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Daily AI cap check. Premium accounts have no cap. Free accounts get
 * FREE_AI_DAILY_LIMIT successful AI actions per day. If usage cannot be read
 * (for example before the analytics migration runs), the call is allowed.
 */
export async function checkAiAccess(userId: string): Promise<{ allowed: boolean; used: number; limit: number }> {
  const status = await getPremiumStatus(userId);
  if (status.active) return { allowed: true, used: 0, limit: FREE_AI_DAILY_LIMIT };

  const used = await countAiUsageToday(userId);
  if (used === null) return { allowed: true, used: 0, limit: FREE_AI_DAILY_LIMIT };

  return { allowed: used < FREE_AI_DAILY_LIMIT, used, limit: FREE_AI_DAILY_LIMIT };
}

// ---------------------------------------------------------------------------
// Write side (service role only; called by the callback, webhook and actions)
// ---------------------------------------------------------------------------

async function findUserIdByEmail(email: string): Promise<string | null> {
  try {
    const admin = await createAdminClient();
    const { data, error } = await admin.from("users").select("id").ilike("email", email).maybeSingle();
    if (error) {
      console.warn("User lookup by email failed:", error.message);
      return null;
    }
    return (data?.id as string | undefined) ?? null;
  } catch (err) {
    console.warn("User lookup by email failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

async function findUserBySubscriptionCode(subscriptionCode: string | null): Promise<string | null> {
  if (!subscriptionCode) return null;
  try {
    const admin = await createAdminClient();
    const { data, error } = await admin
      .from("subscriptions")
      .select("user_id")
      .eq("paystack_subscription_code", subscriptionCode)
      .maybeSingle();
    if (error) {
      console.warn("Subscription lookup failed:", error.message);
      return null;
    }
    return (data?.user_id as string | undefined) ?? null;
  } catch (err) {
    console.warn("Subscription lookup failed:", err instanceof Error ? err.message : err);
    return null;
  }
}

type ActivateInput = {
  userId: string;
  email?: string | null;
  periodEnd?: unknown;
  extendFromExisting?: boolean;
  subscriptionCode?: string | null;
  emailToken?: string | null;
  customerCode?: string | null;
  source: string;
};

async function activatePremium(input: ActivateInput): Promise<{ ok: boolean; error?: string }> {
  if (!hasServiceRole()) return { ok: false, error: "Supabase service role key is not configured." };

  try {
    const admin = await createAdminClient();
    const { data: existingData } = await admin
      .from("subscriptions")
      .select("current_period_end, paystack_subscription_code, status")
      .eq("user_id", input.userId)
      .maybeSingle();

    const existing = existingData as {
      current_period_end: string | null;
      paystack_subscription_code: string | null;
      status: string | null;
    } | null;

    const now = new Date();
    const existingEnd = existing?.current_period_end ? parsePeriodEnd(existing.current_period_end) : null;
    const existingOpen = Boolean(existingEnd && existingEnd > now);

    let periodEnd = parsePeriodEnd(input.periodEnd);
    if (!periodEnd) {
      const start = input.extendFromExisting && existingOpen && existingEnd ? existingEnd : now;
      periodEnd = addOneMonth(start);
    }

    const payload: Record<string, unknown> = {
      user_id: input.userId,
      plan: PREMIUM_PLAN,
      status: "active",
      cancel_at_period_end: false,
      current_period_end: periodEnd.toISOString(),
      updated_at: now.toISOString(),
    };
    if (input.subscriptionCode) payload.paystack_subscription_code = input.subscriptionCode;
    if (input.emailToken) payload.paystack_email_token = input.emailToken;
    if (input.customerCode) payload.paystack_customer_code = input.customerCode;

    const { error } = await admin.from("subscriptions").upsert(payload, { onConflict: "user_id" });
    if (error) {
      console.error("Premium activation failed:", error.message);
      return { ok: false, error: error.message };
    }

    const renewal = Boolean(existing?.paystack_subscription_code) && existingOpen;
    await logActivity({
      userId: input.userId,
      userEmail: input.email ?? null,
      userRole: "candidate",
      eventType: renewal ? "premium_renewed" : "premium_started",
      description: renewal ? "Renewed JOMP Premium" : "Started JOMP Premium",
      metadata: {
        source: input.source,
        period_end: periodEnd.toISOString(),
        subscription_code: input.subscriptionCode ?? existing?.paystack_subscription_code ?? null,
      },
    });

    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Premium activation failed.";
    console.error("Premium activation failed:", message);
    return { ok: false, error: message };
  }
}

export type ChargeActivationInput = {
  reference: string;
  userId: string;
  email?: string | null;
  amountKobo?: number | null;
  currency?: string | null;
  subscriptionCode?: string | null;
  customerCode?: string | null;
  source: string;
};

/**
 * Applies one successful Paystack charge. Safe to call twice for the same
 * reference (callback plus webhook): the second call is a no-op.
 */
export async function activatePremiumFromCharge(
  input: ChargeActivationInput,
): Promise<{ ok: boolean; duplicate?: boolean; error?: string }> {
  if (!input.reference || !input.userId) return { ok: false, error: "Missing payment reference or user." };
  if (!hasServiceRole()) return { ok: false, error: "Supabase service role key is not configured." };
  if (input.currency && input.currency.toUpperCase() !== "NGN") {
    return { ok: false, error: "Unexpected payment currency." };
  }
  if (typeof input.amountKobo === "number" && input.amountKobo < PREMIUM_AMOUNT_KOBO) {
    return { ok: false, error: "Payment amount is less than the Premium price." };
  }

  const eventKey = `charge.success:${input.reference}`;

  try {
    const admin = await createAdminClient();
    const { error: eventError } = await admin.from("paystack_events").insert({
      event_key: eventKey,
      event_type: "charge.success",
      user_id: input.userId,
      amount_kobo: typeof input.amountKobo === "number" ? input.amountKobo : null,
    });

    if (eventError) {
      if (eventError.code === "23505") return { ok: true, duplicate: true };
      // Do not drop a paid charge because the log table is missing.
      console.warn("Paystack event log write failed:", eventError.message);
    }

    const result = await activatePremium({
      userId: input.userId,
      email: input.email,
      extendFromExisting: true,
      subscriptionCode: input.subscriptionCode ?? null,
      customerCode: input.customerCode ?? null,
      source: input.source,
    });

    if (!result.ok) {
      // Let Paystack retry the webhook.
      await admin.from("paystack_events").delete().eq("event_key", eventKey);
      return result;
    }

    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Premium activation failed.";
    console.error("Premium activation failed:", message);
    return { ok: false, error: message };
  }
}

export async function markCancelAtPeriodEnd(input: {
  userId?: string | null;
  subscriptionCode?: string | null;
  email?: string | null;
  source: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!hasServiceRole()) return { ok: false, error: "Supabase service role key is not configured." };

  try {
    let userId = input.userId ?? null;
    if (!userId) userId = await findUserBySubscriptionCode(input.subscriptionCode ?? null);
    if (!userId && input.email) userId = await findUserIdByEmail(input.email);
    if (!userId) return { ok: true };

    const admin = await createAdminClient();
    const { error } = await admin
      .from("subscriptions")
      .update({ cancel_at_period_end: true, updated_at: new Date().toISOString() })
      .eq("user_id", userId);

    if (error) {
      console.error("Premium cancel update failed:", error.message);
      return { ok: false, error: error.message };
    }

    await logActivity({
      userId,
      userEmail: input.email ?? null,
      userRole: "candidate",
      eventType: "premium_cancelled",
      description: "Turned off JOMP Premium renewal",
      metadata: { source: input.source, subscription_code: input.subscriptionCode ?? null },
    });

    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not update the Premium subscription.";
    console.error("Premium cancel update failed:", message);
    return { ok: false, error: message };
  }
}

// ---------------------------------------------------------------------------
// Webhook handling
// ---------------------------------------------------------------------------

export async function handlePaystackEvent(event: string, data: Record<string, unknown>): Promise<void> {
  const record = data ?? {};
  const customer = isRecord(record.customer) ? record.customer : {};
  const customerEmail = asString(customer.email)?.toLowerCase() ?? null;
  const customerCode = asString(customer.customer_code);
  const userIdFromMeta = metadataUserId(record.metadata);

  if (event === "charge.success") {
    const reference = asString(record.reference);
    if (!reference || asString(record.status) !== "success") return;

    let userId = userIdFromMeta;
    if (!userId) userId = await findUserBySubscriptionCode(asString(record.subscription_code));
    if (!userId && customerEmail) userId = await findUserIdByEmail(customerEmail);
    if (!userId) {
      console.warn("Paystack charge.success: no JOMP user for reference", reference);
      return;
    }

    const result = await activatePremiumFromCharge({
      reference,
      userId,
      email: customerEmail,
      amountKobo: asNumber(record.amount),
      currency: asString(record.currency),
      subscriptionCode: asString(record.subscription_code),
      customerCode,
      source: "webhook:charge.success",
    });
    if (!result.ok) throw new Error(result.error || "Could not activate Premium.");
    return;
  }

  if (event === "subscription.create") {
    const subscriptionCode = asString(record.subscription_code);
    const plan = isRecord(record.plan) ? record.plan : {};
    const planCode = asString(plan.plan_code);
    const expectedPlan = paystackPremiumPlanCode();
    if (expectedPlan && planCode && planCode !== expectedPlan) return; // another Paystack plan

    let userId = userIdFromMeta;
    if (!userId) userId = await findUserBySubscriptionCode(subscriptionCode);
    if (!userId && customerEmail) userId = await findUserIdByEmail(customerEmail);
    if (!userId) {
      console.warn("Paystack subscription.create: no JOMP user for subscription", subscriptionCode);
      return;
    }

    const result = await activatePremium({
      userId,
      email: customerEmail,
      periodEnd: record.next_payment_date,
      subscriptionCode,
      emailToken: asString(record.email_token),
      customerCode,
      source: "webhook:subscription.create",
    });
    if (!result.ok) throw new Error(result.error || "Could not activate Premium.");
    return;
  }

  if (event === "invoice.update") {
    if (asString(record.status) !== "success") return;
    const subscription = isRecord(record.subscription) ? record.subscription : {};
    const subscriptionCode = asString(subscription.subscription_code);
    const periodEnd = parsePeriodEnd(subscription.next_payment_date);
    if (!periodEnd) return; // charge.success already handled the billing period

    let userId = userIdFromMeta;
    if (!userId) userId = await findUserBySubscriptionCode(subscriptionCode);
    if (!userId && customerEmail) userId = await findUserIdByEmail(customerEmail);
    if (!userId) return;

    const result = await activatePremium({
      userId,
      email: customerEmail,
      periodEnd,
      subscriptionCode,
      customerCode,
      source: "webhook:invoice.update",
    });
    if (!result.ok) throw new Error(result.error || "Could not update Premium.");
    return;
  }

  if (event === "subscription.not_renew" || event === "subscription.disable") {
    const result = await markCancelAtPeriodEnd({
      subscriptionCode: asString(record.subscription_code),
      email: customerEmail,
      source: `webhook:${event}`,
    });
    if (!result.ok) throw new Error(result.error || "Could not update Premium subscription.");
  }
}
