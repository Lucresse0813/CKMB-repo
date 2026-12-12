"use client";

import { FormEvent, useState } from "react";
import { LoaderCircle, MapPin, Plus, Save } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase/browser";

type Checkpoint = {
  id: string;
  name: string;
  location: string;
  active: boolean;
  created_at: string;
};

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "The checkpoint could not be saved.";
}

export function CheckpointManager({ initialCheckpoints }: { initialCheckpoints: Checkpoint[] }) {
  const [checkpoints, setCheckpoints] = useState(initialCheckpoints);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function createCheckpoint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const supabase = createBrowserSupabase();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user) throw new Error("Sign in is required.");
      const { data, error: insertError } = await supabase
        .from("checkpoints")
        .insert({ name: name.trim(), location: location.trim(), created_by: user.id })
        .select("id, name, location, active, created_at")
        .single();
      if (insertError) throw insertError;
      setCheckpoints((current) => [...current, data].sort((a, b) => a.name.localeCompare(b.name)));
      setName("");
      setLocation("");
      setMessage("Checkpoint added.");
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  async function setActive(checkpoint: Checkpoint, active: boolean) {
    setError("");
    setMessage("");
    try {
      const { data, error: updateError } = await createBrowserSupabase()
        .from("checkpoints")
        .update({ active, updated_at: new Date().toISOString() })
        .eq("id", checkpoint.id)
        .select("id")
        .maybeSingle();
      if (updateError) throw updateError;
      if (!data) throw new Error("Checkpoint was not updated.");
      setCheckpoints((current) =>
        current.map((item) => item.id === checkpoint.id ? { ...item, active } : item),
      );
      setMessage(active ? "Checkpoint activated." : "Checkpoint deactivated.");
    } catch (caught) {
      setError(getErrorMessage(caught));
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={createCheckpoint} className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-[#26744d]"><Plus size={19} /></div>
          <div><h2 className="font-bold">Add a checkpoint</h2><p className="text-sm text-slate-500">Only active locations can be assigned or used for scanning.</p></div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold text-slate-700">Checkpoint name
            <input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={120} className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3" placeholder="Checkpoint 1" />
          </label>
          <label className="text-sm font-semibold text-slate-700">Location
            <input value={location} onChange={(event) => setLocation(event.target.value)} required minLength={2} maxLength={240} className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3" placeholder="Kiamba main entrance" />
          </label>
        </div>
        <button disabled={saving} className="mt-4 flex h-10 items-center gap-2 rounded-lg bg-[#26744d] px-4 text-sm font-bold text-white disabled:opacity-60">
          {saving ? <LoaderCircle size={16} className="animate-spin" /> : <Plus size={16} />} Add checkpoint
        </button>
      </form>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b px-5 py-4"><h2 className="font-bold">Checkpoint locations</h2><p className="mt-1 text-xs text-slate-500">{checkpoints.length} configured</p></div>
        {checkpoints.length ? (
          <ul className="divide-y">
            {checkpoints.map((checkpoint) => (
              <li key={checkpoint.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                <MapPin className="hidden shrink-0 text-[#26744d] sm:block" size={19} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{checkpoint.name}</p>
                  <p className="mt-1 text-sm text-slate-500">{checkpoint.location}</p>
                </div>
                <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-bold ${checkpoint.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                  {checkpoint.active ? "Active" : "Inactive"}
                </span>
                <button
                  type="button"
                  onClick={() => void setActive(checkpoint, !checkpoint.active)}
                  className="flex h-9 items-center justify-center gap-2 rounded-lg border px-3 text-xs font-bold hover:bg-slate-50"
                >
                  <Save size={14} /> {checkpoint.active ? "Deactivate" : "Activate"}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="grid min-h-36 place-items-center px-5 text-sm text-slate-500">No checkpoints configured yet.</div>
        )}
      </section>
    </div>
  );
}
