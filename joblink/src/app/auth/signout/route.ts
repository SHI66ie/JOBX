import { createClient } from "@/utils/supabase/server";
import { clearAuthJsCookies } from "@/utils/auth-cookies";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const cookieStore = await cookies();
  revalidatePath("/", "layout");
  const origin = new URL(request.url).origin;
  const response = NextResponse.redirect(new URL("/", origin), { status: 303 });
  clearAuthJsCookies(cookieStore.getAll(), response.cookies);
  return response;
}
