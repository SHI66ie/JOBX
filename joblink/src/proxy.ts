import { type NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";

// Auth.js' own routes need their cookies mid-flow (pkce verifier, state, callback).
const AUTH_FLOW = /^\/(api\/auth|auth)(\/|$)/;

export async function proxy(request: NextRequest) {
  // update user's auth session on every request
  const response = await updateSession(request).catch((error) => {
    console.error("[proxy] updateSession error:", error);
    return NextResponse.next({ request });
  });

  // Leftover Auth.js cookies inflate the Cookie header past Netlify's limit and
  // the request 400s. The Supabase session is the real one, so drop them.
  if (!AUTH_FLOW.test(request.nextUrl.pathname)) {
    for (const { name } of request.cookies.getAll()) {
      if (name.includes("authjs")) {
        // `secure` must match on __Secure- cookies or browsers ignore the delete.
        response.cookies.delete({
          name,
          path: "/",
          secure: name.startsWith("__Secure-"),
        });
      }
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * Feel free to modify this pattern to include more paths.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
