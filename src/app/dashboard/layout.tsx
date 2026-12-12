import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { DashboardShell } from "@/components/dashboard-shell";
import { isAuthSessionStatus } from "@/lib/session-status";

async function AuthenticatedDashboard({ children }: { children: React.ReactNode }) {
  await connection();
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");
  const { data: sessionStatus, error } = await supabase.rpc("get_auth_session_status");
  if (error) throw error;
  if (!isAuthSessionStatus(sessionStatus)) throw new Error("Session status response is invalid.");
  if (!sessionStatus.valid) redirect("/?session=expired");
  if (sessionStatus.role === "checkpoint") redirect("/checkpoint");
  if (sessionStatus.role !== "admin") redirect("/");
  return <DashboardShell email={user.email} userId={user.id}>{children}</DashboardShell>;
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <AuthenticatedDashboard>{children}</AuthenticatedDashboard>
    </Suspense>
  );
}
