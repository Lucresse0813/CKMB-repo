import { createServerSupabase } from "@/lib/supabase/server";
import { ClientForm } from "@/components/client-form";

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: client } = await supabase.from("clients").select("*").eq("id", id).eq("owner_id", user!.id).single();
  if (!client) return <div className="rounded-2xl border bg-white p-8 text-center">Client not found.</div>;
  return <div><div className="mb-7"><p className="text-sm font-semibold text-[#26744d]">Client Profiles</p><h1 className="mt-1 text-3xl font-bold">Edit Client</h1></div><ClientForm initial={client} /></div>;
}
