import crypto from "node:crypto";

const PAYSTACK_API = "https://api.paystack.co";

/** Naira price of JOMP Premium. Must match the amount on the Paystack plan. */
export const PREMIUM_PRICE_NGN = 2500;
export const PREMIUM_AMOUNT_KOBO = PREMIUM_PRICE_NGN * 100;

export type PaystackResult<T> = { status: boolean; message: string; data?: T };

export type PaystackTransactionData = {
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
  paid_at?: string | null;
  customer?: { email?: string | null; customer_code?: string | null };
  metadata?: unknown;
  plan?: { plan_code?: string | null } | string | null;
  subscription_code?: string | null;
};

export type PaystackInitializeData = {
  authorization_url?: string;
  access_code?: string;
  reference?: string;
};

function paystackSecretKey(): string | null {
  return process.env.PAYSTACK_SECRET_KEY?.trim() || null;
}

export function paystackPremiumPlanCode(): string | null {
  return process.env.PAYSTACK_PREMIUM_PLAN_CODE?.trim() || null;
}

export function paystackConfigured(): boolean {
  return Boolean(paystackSecretKey() && paystackPremiumPlanCode());
}

async function paystackRequest<T>(
  path: string,
  options: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<PaystackResult<T>> {
  const key = paystackSecretKey();
  if (!key) {
    return { status: false, message: "Paystack is not configured on this server." };
  }

  try {
    const response = await fetch(`${PAYSTACK_API}${path}`, {
      method: options.method ?? "GET",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
    });

    const payload = (await response.json().catch(() => null)) as PaystackResult<T> | null;
    if (!payload) {
      return { status: false, message: `Paystack returned HTTP ${response.status}.` };
    }
    return payload;
  } catch (err) {
    return {
      status: false,
      message: err instanceof Error ? err.message : "Could not reach Paystack.",
    };
  }
}

/** Starts a hosted Paystack checkout for the monthly Premium plan. */
export async function initializePremiumTransaction(input: {
  email: string;
  userId: string;
  reference: string;
  callbackUrl: string;
}): Promise<PaystackResult<PaystackInitializeData>> {
  const plan = paystackPremiumPlanCode();
  if (!plan) {
    return { status: false, message: "Paystack is not configured on this server." };
  }

  return paystackRequest<PaystackInitializeData>("/transaction/initialize", {
    method: "POST",
    body: {
      email: input.email,
      amount: PREMIUM_AMOUNT_KOBO,
      plan,
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: { user_id: input.userId, product: "jomp_premium" },
    },
  });
}

export async function verifyPaystackTransaction(reference: string): Promise<PaystackResult<PaystackTransactionData>> {
  return paystackRequest<PaystackTransactionData>(`/transaction/verify/${encodeURIComponent(reference)}`);
}

export async function disablePaystackSubscription(code: string, token: string): Promise<PaystackResult<unknown>> {
  return paystackRequest("/subscription/disable", {
    method: "POST",
    body: { code, token },
  });
}

/** Paystack signs webhooks with HMAC-SHA512 of the raw body, using the secret key. */
export function verifyPaystackSignature(rawBody: string, signature: string | null | undefined): boolean {
  const key = paystackSecretKey();
  if (!key || !signature) return false;

  const expected = crypto.createHmac("sha512", key).update(rawBody).digest("hex");
  const expectedBuffer = Buffer.from(expected, "utf8");
  const signatureBuffer = Buffer.from(signature, "utf8");
  if (expectedBuffer.length !== signatureBuffer.length) return false;
  return crypto.timingSafeEqual(expectedBuffer, signatureBuffer);
}
