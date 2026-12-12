"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { Eye, EyeOff, LoaderCircle, LockKeyhole, Mail } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { isAuthSessionStatus } from "@/lib/session-status";

export default function AuthPage() {
  return (
    <Suspense fallback={null}>
      <AuthForm />
    </Suspense>
  );
}

function AuthForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const sessionNotice = searchParams.get("session");
  const [sessionCleanupPending, setSessionCleanupPending] = useState(sessionNotice === "expired");
  const callbackError = searchParams.get("auth") === "failed"
    ? "The invitation or password-reset link is invalid or has expired. Ask an administrator to send a new one."
    : "";
  const sessionMessage = sessionNotice === "expired"
    ? "Your session has ended or expired. Sign in again to continue."
    : sessionNotice === "unavailable"
      ? "Your session could not be verified. Please try again shortly."
      : "";

  useEffect(() => {
    if (sessionNotice === "expired") {
      void createBrowserSupabase().auth.signOut().then(({ error: signOutError }) => {
        if (signOutError) console.error("Could not clear the expired session:", signOutError);
      }).catch((signOutError: unknown) => {
        console.error("Could not clear the expired session:", signOutError);
      }).finally(() => setSessionCleanupPending(false));
    }
  }, [sessionNotice]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sessionCleanupPending) return;
    setError("");
    setSuccess("");
    setLoading(true);
    const form = new FormData(event.currentTarget);
    const supabase = createBrowserSupabase();
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));

    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (signInError) throw signInError;

      const { data: sessionStatus, error: sessionError } = await supabase.rpc("get_auth_session_status");
      if (sessionError) throw sessionError;
      if (!isAuthSessionStatus(sessionStatus) || !sessionStatus.valid) {
        await supabase.auth.signOut();
        throw new Error("This account is inactive or its session could not be verified. Contact an administrator.");
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", data.user.id)
        .maybeSingle();
      if (profileError) throw profileError;

      if (profile?.role === "admin") {
        router.push("/dashboard");
      } else if (profile?.role === "checkpoint") {
        router.push("/checkpoint");
      } else {
        await supabase.auth.signOut();
        throw new Error("This account has not been assigned an authorized role. Contact an administrator.");
      }
      router.refresh();
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : typeof caught === "object" &&
              caught !== null &&
              "message" in caught &&
              typeof caught.message === "string"
            ? caught.message
            : "Authentication failed.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  async function sendPasswordReset() {
    const form = document.querySelector("form");
    const email = form ? String(new FormData(form).get("email") || "").trim() : "";
    if (!email) {
      setError("Enter your email address first.");
      return;
    }

    setLoading(true);
    setError("");
    const resetUrl = process.env.NEXT_PUBLIC_APP_URL || window.location.origin;
    const { error: resetError } = await createBrowserSupabase().auth.resetPasswordForEmail(email, {
      redirectTo: `${resetUrl.replace(/\/+$/, "")}/auth/callback?next=%2Freset-password`,
    });
    setLoading(false);
    if (resetError) {
      setError(resetError.message);
      return;
    }
    setSuccess("Password reset instructions sent.");
  }

  return (
    <main className="min-h-screen bg-[#edf3ef] px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl overflow-hidden rounded-[28px] border border-white/70 bg-white shadow-[0_24px_70px_rgba(27,79,57,.12)] lg:grid-cols-[1.05fr_.95fr]">
        <section className="relative hidden overflow-hidden bg-[#174d35] p-12 text-white lg:flex lg:flex-col lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-white/10 text-xs font-bold">DENR</div>
            <div>
              <p className="font-semibold">CENRO Kiamba</p>
              <p className="text-xs text-emerald-100/70">Client Management System</p>
            </div>
          </div>
          <div className="relative max-w-md">
            <p className="mb-5 text-sm font-semibold uppercase tracking-[.25em] text-emerald-200">Secure records</p>
            <h1 className="text-5xl font-semibold leading-[1.08]">Client information, organized and protected.</h1>
            <p className="mt-6 max-w-sm text-base leading-7 text-emerald-50/75">
              Manage client profiles and share authorized information through secure QR codes.
            </p>
          </div>
          <p className="text-xs text-emerald-100/60">DENR CENRO Kiamba · Administrative Portal</p>
        </section>

        <section className="flex items-center justify-center px-6 py-10 sm:px-12 lg:px-16">
          <div className="w-full max-w-md">
            <div className="mb-8">
              <p className="text-sm font-semibold text-[#26744d]">Welcome back</p>
              <h2 className="mt-2 text-3xl font-bold text-slate-900">Sign in to your account</h2>
              <p className="mt-3 text-sm leading-6 text-slate-500">
                Accounts are provisioned by administrators. Contact your administrator if you need access.
              </p>
            </div>
            {(error || callbackError || sessionMessage) && (
              <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error || callbackError || sessionMessage}
              </div>
            )}
            {success && (
              <div role="status" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                {success}
              </div>
            )}
            <form onSubmit={handleSubmit} className="space-y-5">
              <label className="block text-sm font-semibold text-slate-700">
                Email address
                <div className="mt-2 flex items-center rounded-xl border border-slate-200 px-3">
                  <Mail size={18} className="text-slate-400" />
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    className="h-12 w-full border-0 bg-transparent px-3 outline-none"
                    placeholder="admin@example.com"
                  />
                </div>
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Password
                <div className="mt-2 flex items-center rounded-xl border border-slate-200 px-3">
                  <LockKeyhole size={18} className="text-slate-400" />
                  <input
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    className="h-12 w-full border-0 bg-transparent px-3 outline-none"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="text-slate-400"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
              <div className="flex justify-end text-sm">
                <button
                  type="button"
                  onClick={sendPasswordReset}
                  disabled={loading}
                  className="font-semibold text-[#26744d] hover:text-[#174d35] disabled:opacity-50"
                >
                  Forgot password?
                </button>
              </div>
              <button
                disabled={loading || sessionCleanupPending}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#26744d] text-sm font-bold text-white transition-colors hover:bg-[#1d6040] disabled:opacity-60"
              >
                {(loading || sessionCleanupPending) && <LoaderCircle size={17} className="animate-spin" />}
                {sessionCleanupPending ? "Ending expired session…" : loading ? "Please wait…" : "Sign In"}
              </button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
