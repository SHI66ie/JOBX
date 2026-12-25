import { NextResponse } from "next/server";
import { verifyPaystackTransaction } from "@/lib/paystack";
import { activatePremiumFromCharge, metadataUserId } from "@/lib/premium";

export const dynamic = "force-dynamic";

function siteBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  return (configured || "https://jomponline.com").replace(/\/+$/, "");
}

/**
 * Paystack sends the browser here after checkout with ?reference=...
 * The reference is verified with Paystack before Premium turns on.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const reference = url.searchParams.get("reference") || url.searchParams.get("trxref") || "";
  const base = siteBaseUrl();

  if (!reference) {
    return NextResponse.redirect(`${base}/dashboard/premium?status=failed`);
  }

  const verified = await verifyPaystackTransaction(reference);
  const tx = verified.data;

  if (!verified.status || tx?.status !== "success") {
    return NextResponse.redirect(`${base}/dashboard/premium?status=failed`);
  }

  const userId = metadataUserId(tx.metadata);
  if (!userId) {
    return NextResponse.redirect(`${base}/dashboard/premium?status=failed`);
  }

  const result = await activatePremiumFromCharge({
    reference: tx.reference || reference,
    userId,
    email: tx.customer?.email ?? null,
    amountKobo: typeof tx.amount === "number" ? tx.amount : null,
    currency: tx.currency ?? null,
    subscriptionCode: tx.subscription_code ?? null,
    customerCode: tx.customer?.customer_code ?? null,
    source: "callback",
  });

  if (!result.ok) {
    console.error("Paystack callback activation failed:", result.error);
    return NextResponse.redirect(`${base}/dashboard/premium?status=failed`);
  }

  return NextResponse.redirect(`${base}/dashboard/premium?status=success`);
}
