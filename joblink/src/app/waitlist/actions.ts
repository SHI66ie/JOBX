"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { logActivity } from "@/lib/admin-events";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Returns the client IP from Netlify's trusted header, or null if absent. */
async function getTrustedNetlifyIp(): Promise<string | null> {
  const store = await headers();
  const raw = store.get("x-nf-client-connection-ip");
  if (!raw) return null;

  let ip = raw.trim();
  if (ip.startsWith("[")) {
    ip = ip.slice(1, ip.indexOf("]") > 0 ? ip.indexOf("]") : undefined);
  } else if (ip.includes(".") && ip.includes(":")) {
    ip = ip.split(":")[0];
  }
  if (ip.toLowerCase().startsWith("::ffff:")) ip = ip.slice(7);
  return ip ? ip.toLowerCase() : null;
}

function hashIp(ip: string): string {
  return createHash("sha256").update(ip).digest("hex");
}

/**
 * Persists a jobseeker waitlist signup from the server using the service role key.
 * Direct client/anon inserts are disabled; one spot is allowed per email and per IP.
 */
export async function joinWaitlist(input: { email: string }): Promise<{ error?: string }> {
  const email = String(input.email || "").trim().toLowerCase();

  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    return { error: "Enter a valid email address." };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Waitlist: Supabase server credentials are not configured (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).");
    return { error: "We couldn't save your spot right now. Please try again in a moment." };
  }

  const ip = await getTrustedNetlifyIp();
  if (!ip) {
    console.error("Waitlist: missing x-nf-client-connection-ip header.");
    return { error: "We couldn't verify your connection. Please try again." };
  }

  const ip_hash = hashIp(ip);
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: signup, error } = await supabase
    .from("waitlist_signups")
    .insert({ email, role: "applicant", source: "waitlist", ip_hash })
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
