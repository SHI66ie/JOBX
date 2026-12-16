"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createClient } from "@/utils/supabase/server";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Returns the client IP address from proxy headers, or null if it is not available. */
async function getClientIp(): Promise<string | null> {
  const store = await headers();
  const forwarded = store.get("x-forwarded-for");
  const raw =
    store.get("x-nf-client-connection-ip") ||
    (forwarded ? forwarded.split(",")[0] : null) ||
    store.get("x-real-ip");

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
  return ip || null;
}

function hashIp(ip: string): string {
  return createHash("sha256").update(ip).digest("hex");
}

/**
 * Persists a jobseeker waitlist signup in Supabase. The waitlist is public, so
 * this runs with the anon key against the insert-only RLS policy on waitlist_signups.
 * One spot is allowed per email address and per IP address.
 */
export async function joinWaitlist(input: { email: string }): Promise<{ error?: string }> {
  const email = String(input.email || "").trim().toLowerCase();

  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    return { error: "Enter a valid email address." };
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) {
    console.error("Waitlist: Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).");
    return { error: "We couldn't save your spot right now. Please try again in a moment." };
  }

  const ip = await getClientIp();
  const ip_hash = ip ? hashIp(ip) : null;

  const supabase = await createClient();
  const { error } = await supabase
    .from("waitlist_signups")
    .insert({ email, role: "applicant", source: "waitlist", ip_hash });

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

  return {};
}
