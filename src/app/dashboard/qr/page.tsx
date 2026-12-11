import Link from "next/link";
import { Eye, Download } from "lucide-react";
import { createServerSupabase } from "@/lib/supabase/server";

export default async function QRPage() {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: clients } = await supabase.from("clients").select("id, full_name, contact_number, gender, created_at").eq("owner_id", user!.id).order("created_at", { ascending: false });
  const { data: tokens } = await supabase.from("qr_tokens").select("client_id, token, active").in("client_id", (clients || []).map((client) => client.id));

  return <div><div className="mb-7"><p className="text-sm font-semibold text-[#26744d]">Secure Links</p><h1 className="mt-1 text-3xl font-bold">QR Codes</h1></div><div className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white"><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="border-b bg-slate-50 text-xs uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-4">Client</th><th className="px-5 py-4">Status</th><th className="px-5 py-4">Public URL</th><th className="px-5 py-4">Actions</th></tr></thead><tbody className="divide-y">{(clients || []).map((client) => { const token = tokens?.find((item) => item.client_id === client.id); return <tr key={client.id}><td className="px-5 py-4 font-semibold">{client.full_name}</td><td className="px-5 py-4"><span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${token?.active ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}><span className={`mr-1.5 h-1.5 w-1.5 rounded-full ${token?.active ? "bg-emerald-500" : "bg-red-500"}`} />{token?.active ? "Active" : "Revoked"}</span></td><td className="max-w-[340px] truncate px-5 py-4 text-slate-500">{token ? `/qr/${token.token}` : "Not generated"}</td><td className="px-5 py-4"><Link href={`/dashboard/clients/${client.id}`} className="flex h-9 items-center rounded-lg border px-3 text-xs font-bold"><Eye size={15} className="mr-2" />Manage QR</Link></td></tr>; })}</tbody></table></div>{(!clients || clients.length === 0) && <div className="grid h-48 place-items-center text-slate-500">No QR codes generated</div>}</div></div>;
}
