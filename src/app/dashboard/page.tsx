import Link from "next/link";
import { Plus, Users, Mars, Venus, QrCode } from "lucide-react";
import { createServerSupabase } from "@/lib/supabase/server";
import Image from "next/image";

export default async function DashboardPage() {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const clientCount = (gender?: "Male" | "Female") => {
    let query = supabase
      .from("clients")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", user.id);
    if (gender) query = query.eq("gender", gender);
    return query;
  };

  const [total, male, female, qr, recent] = await Promise.all([
    clientCount(),
    clientCount("Male"),
    clientCount("Female"),
    supabase.from("qr_tokens").select("id", { count: "exact", head: true }),
    supabase
      .from("clients")
      .select("id, full_name, contact_number, gender, profile_url, created_at")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(6),
  ]);
  const queryError = total.error || male.error || female.error || qr.error || recent.error;
  if (queryError) throw queryError;
  const recentClients = recent.data || [];
  const profilePaths = recentClients
    .map((client) => client.profile_url)
    .filter((path): path is string => Boolean(path));
  const signedProfiles = profilePaths.length
    ? await supabase.storage.from("client-files").createSignedUrls(profilePaths, 300)
    : { data: [], error: null };
  if (signedProfiles.error) throw signedProfiles.error;
  for (const result of signedProfiles.data || []) {
    if (result.error) throw new Error(result.error);
  }
  const profileUrls = new Map(
    (signedProfiles.data || [])
      .filter((item): item is typeof item & { path: string; signedUrl: string } => Boolean(item.path && item.signedUrl))
      .map((item) => [item.path, item.signedUrl]),
  );
  const recentWithProfiles = recentClients.map((client) => ({
    ...client,
    profileImageUrl: client.profile_url ? profileUrls.get(client.profile_url) : undefined,
  }));
  const cards = [
    { label: "Total Registered", value: total.count || 0, icon: Users, tone: "bg-emerald-50 text-emerald-700" },
    { label: "Male Clients", value: male.count || 0, icon: Mars, tone: "bg-blue-50 text-blue-700" },
    { label: "Female Clients", value: female.count || 0, icon: Venus, tone: "bg-pink-50 text-pink-700" },
    { label: "Generated QR Codes", value: qr.count || 0, icon: QrCode, tone: "bg-amber-50 text-amber-700" },
  ];

  return (
    <div>
      <div className="mb-7 flex items-center justify-between">
        <div><p className="text-sm font-semibold text-[#26744d]">Overview</p><h1 className="mt-1 text-3xl font-bold">Dashboard</h1></div>
        <Link href="/dashboard/clients/new" className="flex h-11 items-center gap-2 rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white"><Plus size={18} />Add New Client</Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => { const Icon = card.icon; return <div key={card.label} className="rounded-2xl border border-slate-200/70 bg-white p-5"><div className={`grid h-11 w-11 place-items-center rounded-xl ${card.tone}`}><Icon size={21} /></div><p className="mt-5 text-3xl font-bold">{card.value}</p><p className="mt-1 text-sm text-slate-500">{card.label}</p></div>; })}
      </div>
      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200/70 bg-white">
        <div className="flex items-center justify-between border-b px-5 py-4"><div><h2 className="font-bold">Recently Registered</h2><p className="mt-1 text-xs text-slate-500">Latest client records</p></div><Link href="/dashboard/clients" className="text-sm font-bold text-[#26744d]">View all</Link></div>
        {recentWithProfiles.length === 0 ? <div className="grid min-h-52 place-items-center text-center"><div><Users className="mx-auto text-slate-300" size={34} /><p className="mt-3 font-semibold">No clients yet</p><Link href="/dashboard/clients/new" className="mt-2 inline-block text-sm font-bold text-[#26744d]">Register your first client</Link></div></div> : <div className="divide-y">{recentWithProfiles.map((client) => <Link href={`/dashboard/clients/${client.id}`} key={client.id} className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-slate-50"><div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-emerald-100 font-bold text-[#26744d]">{client.profileImageUrl ? <Image src={client.profileImageUrl} alt="" width={44} height={44} unoptimized loading="lazy" className="h-full w-full object-cover" /> : client.full_name.charAt(0)}</div><div className="min-w-0 flex-1"><p className="truncate font-semibold">{client.full_name}</p><p className="mt-1 text-xs text-slate-500">{client.contact_number} · {client.gender}</p></div><time className="text-xs text-slate-400">{new Date(client.created_at).toLocaleDateString()}</time></Link>)}</div>}
      </section>
    </div>
  );
}
