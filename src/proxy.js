import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function proxy(request) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    if (request.nextUrl.pathname.startsWith("/dashboard") || request.nextUrl.pathname.startsWith("/checkpoint")) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      url.searchParams.set("setup", "supabase");
      return NextResponse.redirect(url);
    }
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "missing-anon-key",
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isDashboardPath = request.nextUrl.pathname.startsWith("/dashboard");
  const isCheckpointPath = request.nextUrl.pathname.startsWith("/checkpoint");

  if ((isDashboardPath || isCheckpointPath) && !user) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.searchParams.set("session", "expired");
    return NextResponse.redirect(url);
  }

  if (isDashboardPath || isCheckpointPath) {
    const { data: sessionStatus, error } = await supabase.rpc("get_auth_session_status");
    const url = request.nextUrl.clone();
    url.pathname = "/";

    if (error || !sessionStatus || typeof sessionStatus.valid !== "boolean") {
      url.searchParams.set("session", "unavailable");
      return NextResponse.redirect(url);
    }
    if (!sessionStatus.valid) {
      url.searchParams.set("session", "expired");
      return NextResponse.redirect(url);
    }
    if (isDashboardPath && sessionStatus.role === "checkpoint") {
      url.pathname = "/checkpoint";
      return NextResponse.redirect(url);
    }
    if (isDashboardPath && sessionStatus.role !== "admin") {
      return NextResponse.redirect(url);
    }
    if (
      isCheckpointPath &&
      sessionStatus.role !== "admin" &&
      sessionStatus.role !== "checkpoint"
    ) {
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/checkpoint/:path*"],
};
