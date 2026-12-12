import type { User } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { isAuthSessionStatus } from "@/lib/session-status";

type AdminAuthorization =
  | { ok: true; user: User; supabase: Awaited<ReturnType<typeof createServerSupabase>> }
  | { ok: false; status: number; message: string };

export async function requireAdmin(): Promise<AdminAuthorization> {
  const supabase = await createServerSupabase();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError) return { ok: false, status: 401, message: "Authentication could not be verified." };
  if (!user) return { ok: false, status: 401, message: "Sign in is required." };

  const { data: sessionStatus, error: sessionError } = await supabase.rpc("get_auth_session_status");
  if (sessionError || !isAuthSessionStatus(sessionStatus)) {
    return { ok: false, status: 500, message: "Session status could not be verified." };
  }
  if (!sessionStatus.valid) {
    return { ok: false, status: 401, message: "Your session has expired or this account is inactive. Sign in again." };
  }
  if (sessionStatus.role !== "admin") {
    return { ok: false, status: 403, message: "Administrator access is required." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) return { ok: false, status: 500, message: "Account permissions could not be verified." };
  if (profile?.role !== "admin") return { ok: false, status: 403, message: "Administrator access is required." };

  return { ok: true, user, supabase };
}
