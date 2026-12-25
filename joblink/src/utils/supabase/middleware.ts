import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * True when the request carries a Supabase auth cookie. This covers the
 * default `sb-<ref>-auth-token` cookie, its chunked copies (`.0`, `.1`, ...),
 * and the `-auth-token-code-verifier` cookie.
 */
export function hasSupabaseAuthCookie(cookies: ReadonlyArray<{ name: string }>) {
  return cookies.some(({ name }) => name.startsWith("sb-") && name.includes("-auth-token"));
}

/**
 * Refreshes the auth session on every matched request so existing users
 * stay signed in across navigations and page reloads. Anonymous requests
 * with no Supabase cookie skip the network call to Supabase Auth.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  if (!hasSupabaseAuthCookie(request.cookies.getAll())) {
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl!, supabaseKey!, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // IMPORTANT: this refreshes the session and writes updated cookies
  // Do not remove — without it users get logged out on navigation
  await supabase.auth.getUser();

  return supabaseResponse;
}
