"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { logActivity } from "@/lib/admin-events";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Returns the real client IP set by Netlify's edge, or null when it is absent.
 * Do not fall back to x-forwarded-for or x-real-ip: clients can send those
 * headers themselves. If the trusted header is missing, the signup fails
 * closed instead of skipping the one-spot-per-IP limit.
 */
async function getClientIp(): Promise<string | null> {
  const store = await headers();
  const raw = store.get("x-nf-client-connection-ip");
  if (!raw) return null;

  let ip = raw.trim();
  // Strip a port from IPv4 addresses like 1.2.3.4:5678, and brackets from IPv6.
  if (ip.startsWith("[")) {
    ip = ip.slice(1, ip.indexOf("]") > 0 ? ip.indexOf("]") : undefined);
  } else if (ip.includes(".") && ip.includes(":")) {
    ip = ip.split(":")[0];
  }
  // Treat IPv4-mapped IPv6 addresses as plain IPv4.
  if (ip.toLowerCase().startsWith("::ffff:")) ip = ip.slice(7);
  return ip ? ip.toLowerCase() : null;
}

function hashIp(ip: string): string {
  return createHash("sha256").update(ip).digest("hex");
}

/**
 * Persists a jobseeker waitlist signup in Supabase.
 *
 * Inserts run only on the server with the service role key. Anonymous clients
 * have no INSERT permission on public.waitlist_signups, so they cannot bypass
 * the IP check by writing to Supabase directly with the anon key.
 * One spot is allowed per email address and per IP address.
 */
export async function joinWaitlist(input: { email: string }): Promise<{ error?: string }> {
  const email = String(input.email || "").trim().toLowerCase();

  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    return { error: "Enter a valid email address." };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "Waitlist: server-side Supabase access is not configured (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).",
    );
    return { error: "We couldn't save your spot right now. Please try again in a moment." };
  }

  const ip = await getClientIp();
  if (!ip) {
    console.error("Waitlist: missing trusted x-nf-client-connection-ip header.");
    return { error: "We couldn't verify your connection. Please try again in a moment." };
  }

  const supabase = createSupabaseClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: signup, error } = await supabase
    .from("waitlist_signups")
    .insert({ email, role: "applicant", source: "waitlist", ip_hash: hashIp(ip) })
    .select("id")
    .single();

  if (error && error.code === "23505") {
    const detail = `${error.message ?? ""} ${error.details ?? ""}`;
    if (/ip_hash/i.test(detail)) {
      return { error: "This network has already joined the waitlist. Only one spot is allowed per network." };
    }
    // Unique violation on email means this address is already on the list - that is success.
    return {};
  }

  if (error) {
    console.error("Waitlist: could not save signup:", error);
    return {
      error:
        error.code === "42P01" || /relation .* does not exist/i.test(error.message)
          ? "The waitlist isn't set up yet. Please try again later."
          : "We couldn't save your spot right now. Please try again in a moment.",
    };
  }

  await logActivity({
    userEmail: email,
    userRole: "applicant",
    eventType: "waitlist_signup",
    description: "Joined the waitlist",
    metadata: { source: "waitlist", role: "applicant", waitlist_id: signup?.id ?? null },
    sourceKey: signup?.id ? `waitlist:${signup.id}` : null,
  });

  return {};
}
