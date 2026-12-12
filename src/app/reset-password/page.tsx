"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/browser";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    const supabase = createBrowserSupabase();

    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Open the password or invitation link from your email first.");

      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
      if (profileError) throw profileError;

      setMessage("Password updated successfully.");
      window.setTimeout(() => {
        router.replace(profile?.role === "admin" ? "/dashboard" : profile?.role === "checkpoint" ? "/checkpoint" : "/");
        router.refresh();
      }, 500);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The password could not be updated.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#edf3ef] p-6">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-xl">
        <p className="text-sm font-semibold text-[#26744d]">Secure account setup</p>
        <h1 className="mt-2 text-2xl font-bold">Set your password</h1>
        <p className="mt-2 text-sm text-slate-500">Choose a password to finish activating your invited account or reset your existing password.</p>
        {message && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <form onSubmit={submit}>
          <label className="mt-6 block text-sm font-semibold">
            New password
            <input
              type="password"
              minLength={8}
              autoComplete="new-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-2 h-12 w-full rounded-xl border px-3"
            />
          </label>
          <button disabled={saving} className="mt-5 h-12 w-full rounded-xl bg-[#26744d] text-sm font-bold text-white disabled:opacity-60">
            {saving ? "Updating…" : "Update Password"}
          </button>
        </form>
      </div>
    </main>
  );
}
