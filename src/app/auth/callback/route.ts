import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// The password reset email links here (KAN-33). It signs the user in for long enough to set a new password.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/reset", request.url));
  }
  return NextResponse.redirect(new URL("/forgot?expired=1", request.url));
}
