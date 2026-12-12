"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { isAuthSessionStatus } from "@/lib/session-status";

type SessionMonitorProps = {
  userId: string;
  role: "admin" | "checkpoint";
};

export function SessionMonitor({ userId, role }: SessionMonitorProps) {
  const router = useRouter();
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    let active = true;
    let redirecting = false;
    let expiryTimer: number | undefined;

    async function expireSession() {
      if (redirecting) return;
      redirecting = true;
      const signOutRequest = supabase.auth.signOut();
      router.replace("/?session=expired");
      router.refresh();
      const { error } = await signOutRequest;
      if (error) console.error("Could not clear the expired session:", error);
    }

    async function verifySession() {
      const { data, error } = await supabase.rpc("get_auth_session_status");
      if (!active) return;
      if (error || !isAuthSessionStatus(data)) {
        setUnavailable(true);
        return;
      }

      setUnavailable(false);
      if (!data.valid) {
        await expireSession();
        return;
      }
      if (data.role !== role) {
        router.refresh();
        return;
      }

      window.clearTimeout(expiryTimer);
      if (data.expires_at) {
        const remaining = Date.parse(data.expires_at) - Date.parse(data.server_now);
        expiryTimer = window.setTimeout(() => void verifySession(), Math.max(remaining, 0));
      }
    }

    const interval = window.setInterval(() => void verifySession(), 30_000);
    const visibilityHandler = () => {
      if (document.visibilityState === "visible") void verifySession();
    };
    document.addEventListener("visibilitychange", visibilityHandler);

    const channel = supabase
      .channel(`session-profile-${userId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${userId}` },
        () => void verifySession(),
      )
      .subscribe();

    void verifySession();

    return () => {
      active = false;
      window.clearInterval(interval);
      window.clearTimeout(expiryTimer);
      document.removeEventListener("visibilitychange", visibilityHandler);
      void supabase.removeChannel(channel);
    };
  }, [role, router, userId]);

  if (!unavailable) return null;
  return (
    <p role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">
      Session status could not be refreshed. Protected operations remain server-validated.
    </p>
  );
}
