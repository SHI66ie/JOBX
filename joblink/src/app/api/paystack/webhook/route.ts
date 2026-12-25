import { verifyPaystackSignature } from "@/lib/paystack";
import { handlePaystackEvent } from "@/lib/premium";

export const dynamic = "force-dynamic";

/**
 * Paystack webhook. Handles renewals and subscription cancellation events.
 * Configure https://jomponline.com/api/paystack/webhook in the Paystack dashboard.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature");

  if (!verifyPaystackSignature(rawBody, signature)) {
    return new Response("Invalid signature", { status: 401 });
  }

  let payload: { event?: unknown; data?: unknown };
  try {
    payload = JSON.parse(rawBody) as { event?: unknown; data?: unknown };
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const event = typeof payload.event === "string" ? payload.event : "";
  const data =
    payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)
      ? (payload.data as Record<string, unknown>)
      : {};

  try {
    await handlePaystackEvent(event, data);
  } catch (err) {
    console.error("Paystack webhook handler failed:", err instanceof Error ? err.message : err);
    return new Response("Webhook handler error", { status: 500 });
  }

  return Response.json({ received: true });
}
