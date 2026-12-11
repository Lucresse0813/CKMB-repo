"use client";

import { useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/browser";

export default function SettingsPage() {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  return <div><div className="mb-7"><p className="text-sm font-semibold text-[#26744d]">Account</p><h1 className="mt-1 text-3xl font-bold">Settings</h1></div><section className="max-w-2xl rounded-2xl border border-slate-200/70 bg-white p-6"><h2 className="text-lg font-bold">Password</h2><p className="mt-1 text-sm text-slate-500">Send a secure password reset link to your email address.</p>{message && <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>}<button disabled={loading} onClick={async () => { setLoading(true); setMessage(""); const supabase = createBrowserSupabase(); const { data: { user } } = await supabase.auth.getUser(); if (!user?.email) { setMessage("No account email found."); setLoading(false); return; } const { error } = await supabase.auth.resetPasswordForEmail(user.email, { redirectTo: `${window.location.origin}/reset-password` }); setMessage(error?.message || "Password reset instructions sent."); setLoading(false); }} className="mt-5 h-11 rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white disabled:opacity-60">{loading ? "Sending…" : "Send Reset Link"}</button></section></div>;
}
