import Link from "next/link";
import { Plus } from "lucide-react";
import { createServerSupabase } from "@/lib/supabase/server";
import { ClientsTable } from "@/components/clients-table";

const PAGE_SIZE = 8;

export const instant = false;

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; gender?: string; sort?: string; page?: string }>;
}) {
  const params = await searchParams;
  const search = (params.q || "").trim().slice(0, 100);
  const safeSearch = search.replace(/[^\p{L}\p{N} +@-]/gu, " ").trim();
  const gender = params.gender === "Male" || params.gender === "Female" ? params.gender : "All";
  const sort = params.sort === "oldest" ? "oldest" : "newest";
  const parsedPage = Number.parseInt(params.page || "1", 10);
  const page = Number.isSafeInteger(parsedPage) && parsedPage > 0 ? Math.min(parsedPage, 1_000_000) : 1;
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  let request = supabase
    .from("clients")
    .select("id, full_name, contact_number, gender, address, profile_url, created_at", { count: "exact" })
    .eq("owner_id", user.id);
  if (gender !== "All") request = request.eq("gender", gender);
  if (safeSearch) {
    request = request.or(
      `full_name.ilike.%${safeSearch}%,contact_number.ilike.%${safeSearch}%`,
    );
  }
  const { data, count, error } = await request
    .order("created_at", { ascending: sort === "oldest" })
    .order("id", { ascending: true })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (error) throw error;

  return <div><div className="mb-7 flex items-center justify-between"><div><p className="text-sm font-semibold text-[#26744d]">Records</p><h1 className="mt-1 text-3xl font-bold">Client Profiles</h1></div><Link href="/dashboard/clients/new" className="flex h-11 items-center gap-2 rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white transition-colors hover:bg-[#1d6040]"><Plus size={18} />Add New Client</Link></div><ClientsTable key={`${search}|${gender}|${sort}`} clients={data || []} total={count || 0} page={page} pageSize={PAGE_SIZE} initialQuery={search} initialGender={gender} initialSort={sort} /></div>;
}
