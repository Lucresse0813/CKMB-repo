"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, LogOut } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase/browser";

export function CheckpointLogout() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function logout() {
    setLoading(true);
    setError("");
    try {
      const { error: signOutError } = await createBrowserSupabase().auth.signOut();
      if (signOutError) throw signOutError;
      router.replace("/");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The account could not be signed out.");
      setLoading(false);
    }
  }

  return (
    <div className="flex shrink-0 flex-col items-end">
      <button
        type="button"
        onClick={logout}
        disabled={loading}
        className="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold text-white hover:bg-white/20 disabled:opacity-60"
      >
        {loading ? <LoaderCircle size={16} className="animate-spin" /> : <LogOut size={16} />}
        Logout
      </button>
      {error && <span role="alert" className="mt-1 max-w-36 text-right text-[10px] text-red-100">{error}</span>}
    </div>
  );
}
