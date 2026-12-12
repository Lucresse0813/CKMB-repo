"use client";

import { createBrowserClient } from "@supabase/ssr";

export function createBrowserSupabase() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "missing-anon-key",
    {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
      },
      cookieOptions: {
        maxAge: 60 * 60 * 24,
      },
    },
  );
}
