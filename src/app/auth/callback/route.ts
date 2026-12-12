import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextPath = url.searchParams.get("next") === "/reset-password" ? "/reset-password" : "/";
  const destination = new URL(nextPath, url.origin);

  if (!code) {
    destination.searchParams.set("auth", "failed");
    return NextResponse.redirect(destination);
  }

  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    destination.searchParams.set("auth", "failed");
    return NextResponse.redirect(destination);
  }

  return NextResponse.redirect(destination);
}
