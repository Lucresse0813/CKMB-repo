import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { CheckpointScanner } from "@/components/checkpoint-scanner";
import { CheckpointLogout } from "@/components/checkpoint-logout";

type Checkpoint = { id: string; name: string; location: string };

export default async function CheckpointPage() {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, checkpoint_id, full_name")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) throw profileError;
  if (!profile || !["admin", "checkpoint"].includes(profile.role)) redirect("/");

  const query = supabase
    .from("checkpoints")
    .select("id, name, location")
    .eq("active", true)
    .order("name");
  const { data: checkpoints, error: checkpointsError } =
    profile.role === "checkpoint" && profile.checkpoint_id
      ? await query.eq("id", profile.checkpoint_id)
      : await query;
  if (checkpointsError) throw checkpointsError;

  return (
    <main className="min-h-screen bg-[#f3f6f4] px-4 py-6 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-3xl">
        <header className="mb-6 flex flex-col items-stretch justify-between gap-4 rounded-2xl bg-[#174d35] p-5 text-white sm:flex-row sm:items-center sm:p-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.2em] text-emerald-100/70">DENR CENRO Kiamba</p>
            <h1 className="mt-1 text-2xl font-bold">Checkpoint QR Scanner</h1>
            <p className="mt-1 text-sm text-emerald-50/75">
              Signed in as {profile.full_name || user.email || "Checkpoint personnel"}
            </p>
          </div>
          <div className="flex shrink-0 items-center justify-end gap-2">
            {profile.role === "admin" && (
              <Link href="/dashboard" className="rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/20">
                Admin portal
              </Link>
            )}
            <CheckpointLogout />
          </div>
        </header>

        {profile.role === "checkpoint" && !profile.checkpoint_id ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            No checkpoint is assigned to this account. Contact an administrator.
          </div>
        ) : checkpoints?.length ? (
          <CheckpointScanner
            checkpoints={checkpoints as Checkpoint[]}
            assignedCheckpointId={profile.role === "checkpoint" ? profile.checkpoint_id : null}
          />
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
            <h2 className="font-bold">No active checkpoints</h2>
            <p className="mt-2 text-sm text-slate-500">An administrator must add and activate a checkpoint before scanning.</p>
            {profile.role === "admin" && (
              <Link href="/dashboard/checkpoints" className="mt-4 inline-flex rounded-lg bg-[#26744d] px-4 py-2 text-sm font-bold text-white">
                Manage checkpoints
              </Link>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
