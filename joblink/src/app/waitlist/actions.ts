"use server";

import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { logActivity } from "@/lib/admin-events";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DEVICE_COOKIE = "jomp_waitlist_device";
const DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

function hashDevice(deviceId: string): string {
  return createHash("sha256").update(deviceId).digest("hex");
}

/**
 * Returns a stable hash for this browser/device. A random id is stored in a
 * long-lived httpOnly cookie on the first signup and reused after that.
 */
async function getOrCreateDeviceHash(): Promise<string> {
  const store = await cookies();
  const existing = store.get(DEVICE_COOKIE)?.value;
  if (existing) return hashDevice(existing);

  const deviceId = randomUUID();
  store.set(DEVICE_COOKIE, deviceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DEVICE_COOKIE_MAX_AGE,
  });
  return hashDevice(deviceId);
}

/**
 * Persists a jobseeker waitlist signup from the server using the service role key.
 * Direct client/anon inserts are disabled; one spot is allowed per email and per device.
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

  const device_hash = await getOrCreateDeviceHash();
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: signup, error } = await supabase
    .from("waitlist_signups")
    .insert({ email, role: "applicant", source: "waitlist", device_hash })
    .select("id")
    .single();

  if (error && error.code === "23505") {
    const detail = `${error.message ?? ""} ${error.details ?? ""}`;
    if (/device_hash/i.test(detail)) {
      return { error: "This device has already joined the waitlist. Only one spot is allowed per device." };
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
