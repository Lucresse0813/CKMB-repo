"use client";

import { FormEvent, useState } from "react";
import { Eye, EyeOff, LockKeyhole, Mail, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/browser";

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    const form = new FormData(event.currentTarget);
    const supabase = createBrowserSupabase();
    const email = String(form.get("email"));
    const password = String(form.get("password"));

    try {
      if (mode === "signup") {
        const fullName = String(form.get("fullName"));
        const confirmPassword = String(form.get("confirmPassword"));
        if (password !== confirmPassword) throw new Error("Passwords do not match.");
        const { data, error: signUpError } = await supabase.auth.signUp({ email, password });
        if (signUpError) throw signUpError;
        if (data.user) {
          await supabase.from("profiles").upsert({ id: data.user.id, full_name: fullName });
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
      }
      router.push("/dashboard");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#edf3ef] px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl overflow-hidden rounded-[28px] border border-white/70 bg-white shadow-[0_24px_70px_rgba(27,79,57,.12)] lg:grid-cols-[1.05fr_.95fr]">
        <section className="relative hidden overflow-hidden bg-[#174d35] p-12 text-white lg:flex lg:flex-col lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-white/10 text-xs font-bold">DENR</div>
            <div><p className="font-semibold">CENRO Kiamba</p><p className="text-xs text-emerald-100/70">Client Management System</p></div>
          </div>
          <div className="relative max-w-md">
            <p className="mb-5 text-sm font-semibold uppercase tracking-[.25em] text-emerald-200">Secure records</p>
            <h1 className="text-5xl font-semibold leading-[1.08]">Client information, organized and protected.</h1>
            <p className="mt-6 max-w-sm text-base leading-7 text-emerald-50/75">Manage client profiles and share authorized information through secure QR codes.</p>
          </div>
          <p className="text-xs text-emerald-100/60">DENR CENRO Kiamba · Administrative Portal</p>
        </section>
        <section className="flex items-center justify-center px-6 py-10 sm:px-12 lg:px-16">
          <div className="w-full max-w-md">
            <div className="mb-9 flex rounded-xl bg-[#edf3ef] p-1">
              <button type="button" onClick={() => setMode("login")} className={`flex-1 rounded-lg py-2.5 text-sm font-semibold ${mode === "login" ? "bg-white shadow-sm" : "text-slate-500"}`}>Sign In</button>
              <button type="button" onClick={() => setMode("signup")} className={`flex-1 rounded-lg py-2.5 text-sm font-semibold ${mode === "signup" ? "bg-white shadow-sm" : "text-slate-500"}`}>Create Account</button>
            </div>
            <div className="mb-8"><p className="text-sm font-semibold text-[#26744d]">{mode === "login" ? "Welcome back" : "Get started"}</p><h2 className="mt-2 text-3xl font-bold text-slate-900">{mode === "login" ? "Sign in to your account" : "Create an administrator account"}</h2></div>
            {error && <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
            <form onSubmit={handleSubmit} className="space-y-5">
              {mode === "signup" && <label className="block text-sm font-semibold text-slate-700">Full name<div className="mt-2 flex items-center rounded-xl border border-slate-200 px-3"><UserRound size={18} className="text-slate-400" /><input name="fullName" required className="h-12 w-full border-0 bg-transparent px-3 outline-none" placeholder="Juan Dela Cruz" /></div></label>}
              <label className="block text-sm font-semibold text-slate-700">Email address<div className="mt-2 flex items-center rounded-xl border border-slate-200 px-3"><Mail size={18} className="text-slate-400" /><input name="email" type="email" required className="h-12 w-full border-0 bg-transparent px-3 outline-none" placeholder="admin@example.com" /></div></label>
              <label className="block text-sm font-semibold text-slate-700">Password<div className="mt-2 flex items-center rounded-xl border border-slate-200 px-3"><LockKeyhole size={18} className="text-slate-400" /><input name="password" type={showPassword ? "text" : "password"} required minLength={6} className="h-12 w-full border-0 bg-transparent px-3 outline-none" placeholder="••••••••" /><button type="button" onClick={() => setShowPassword((value) => !value)} className="text-slate-400">{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
              {mode === "signup" && <label className="block text-sm font-semibold text-slate-700">Confirm password<div className="mt-2 flex items-center rounded-xl border border-slate-200 px-3"><LockKeyhole size={18} className="text-slate-400" /><input name="confirmPassword" type={showPassword ? "text" : "password"} required minLength={6} className="h-12 w-full border-0 bg-transparent px-3 outline-none" placeholder="••••••••" /></div></label>}
              {mode === "login" && <div className="flex items-center justify-between text-sm"><label className="flex items-center gap-2 text-slate-600"><input type="checkbox" name="remember" className="accent-[#26744d]" /> Remember me</label><button type="button" onClick={async () => { const form = new FormData(document.querySelector("form") as HTMLFormElement); const email = String(form.get("email")); if (!email) return setError("Enter your email address first."); const supabase = createBrowserSupabase(); const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` }); setError(resetError?.message || "Password reset instructions sent."); }} className="font-semibold text-[#26744d]">Forgot password?</button></div>}
              <button disabled={loading} className="h-12 w-full rounded-xl bg-[#26744d] text-sm font-bold text-white disabled:opacity-60">{loading ? "Please wait…" : mode === "login" ? "Sign In" : "Create Account"}</button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
