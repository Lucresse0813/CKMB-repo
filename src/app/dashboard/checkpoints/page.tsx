import { createServerSupabase } from "@/lib/supabase/server";
import { CheckpointManager } from "@/components/checkpoint-manager";

export default async function CheckpointsPage() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("checkpoints")
    .select("id, name, location, active, created_at")
    .order("name");
  if (error) throw error;

  return (
    <div>
      <div className="mb-7">
        <p className="text-sm font-semibold text-[#26744d]">Checkpoint administration</p>
        <h1 className="mt-1 text-3xl font-bold">Checkpoints</h1>
      </div>
      <CheckpointManager initialCheckpoints={data || []} />
    </div>
  );
}
