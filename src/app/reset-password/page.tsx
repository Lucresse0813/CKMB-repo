"use client";

import { useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/browser";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  async function submit() {
    const supabase = createBrowserSupabase();
    const { error } = await supabase.auth.updateUser({ password });
    setMessage(error?.message || "Password updated successfully.");
  }
  return <main className="grid min-h-screen place-items-center bg-[#edf3ef] p-6"><div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-xl"><h1 className="text-2xl font-bold">Reset Password</h1>{message && <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm">{message}</p>}<label className="mt-6 block text-sm font-semibold">New password<input type="password" minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 h-12 w-full rounded-xl border px-3" /></label><button onClick={submit} className="mt-5 h-12 w-full rounded-xl bg-[#26744d] text-sm font-bold text-white">Update Password</button></div></main>;
}
