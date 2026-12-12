import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { SessionMonitor } from "@/components/session-monitor";
import { isAuthSessionStatus } from "@/lib/session-status";

async function AuthorizedCheckpoint({ children }: { children: React.ReactNode }) {
  await connection();
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: sessionStatus, error } = await supabase.rpc("get_auth_session_status");
  if (error) throw error;
  if (!isAuthSessionStatus(sessionStatus)) throw new Error("Session status response is invalid.");
  if (!sessionStatus.valid) redirect("/?session=expired");
  if (sessionStatus.role !== "admin" && sessionStatus.role !== "checkpoint") redirect("/");
  return (
    <>
      <SessionMonitor userId={user.id} role={sessionStatus.role} />
      {children}
    </>
  );
}

export default function CheckpointLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <AuthorizedCheckpoint>{children}</AuthorizedCheckpoint>
    </Suspense>
  );
}
