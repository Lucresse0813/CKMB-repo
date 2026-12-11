import Link from "next/link";
import { Plus } from "lucide-react";
import { createServerSupabase } from "@/lib/supabase/server";
import { ClientsTable } from "@/components/clients-table";

export default async function ClientsPage() {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  const { data } = await supabase.from("clients").select("id, full_name, contact_number, gender, address, profile_url, created_at").eq("owner_id", user!.id).order("created_at", { ascending: false });
  return <div><div className="mb-7 flex items-center justify-between"><div><p className="text-sm font-semibold text-[#26744d]">Records</p><h1 className="mt-1 text-3xl font-bold">Client Profiles</h1></div><Link href="/dashboard/clients/new" className="flex h-11 items-center gap-2 rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white"><Plus size={18} />Add New Client</Link></div><ClientsTable initialClients={data || []} /></div>;
}
