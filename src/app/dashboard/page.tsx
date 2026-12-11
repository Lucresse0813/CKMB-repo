import Link from "next/link";
import Image from "next/image";
import { CalendarDays, Mars, Plus, QrCode, Users, Venus } from "lucide-react";
import { DashboardDateFilter } from "@/components/dashboard-date-filter";
import { createServerSupabase } from "@/lib/supabase/server";

type DatePeriod = "daily" | "monthly" | "yearly";

type DashboardClient = {
  id: string;
  full_name: string;
  contact_number: string;
  gender: string;
  profile_url: string | null;
  created_at: string;
};

type DashboardData = {
  total_clients: number;
  male_clients: number;
  female_clients: number;
  qr_codes: number;
  today_count: number;
  month_count: number;
  year_count: number;
  selected_count: number;
  selected_date: string;
  today_date: string;
  recent_clients: DashboardClient[];
};

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function validDateForPeriod(period: DatePeriod, value: string | undefined) {
  if (!value) return null;
  if (period === "daily" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsedDate = new Date(`${value}T00:00:00.000Z`);
    return Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== value ? null : value;
  }
  if (period === "monthly" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    return `${value}-01`;
  }
  if (period === "yearly" && /^\d{4}$/.test(value) && Number(value) >= 1900) {
    return `${value}-01-01`;
  }
  return null;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string | string[]; date?: string | string[] }>;
}) {
  const params = await searchParams;
  const requestedPeriod = firstParam(params.period);
  const period: DatePeriod =
    requestedPeriod === "monthly" || requestedPeriod === "yearly" ? requestedPeriod : "daily";
  const date = validDateForPeriod(period, firstParam(params.date));

  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase.rpc("get_dashboard_data", {
    p_period: period,
    p_date: date,
  });
  if (error) throw error;
  if (!data) throw new Error("Dashboard summary was not returned by the database.");
  const dashboard = data as DashboardData;

  const profilePaths = dashboard.recent_clients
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
  const recentClients = dashboard.recent_clients.map((client) => ({
    ...client,
    profileImageUrl: client.profile_url ? profileUrls.get(client.profile_url) : undefined,
  }));
  const cards = [
    { label: "Total Registered", value: dashboard.total_clients, icon: Users, tone: "bg-emerald-50 text-emerald-700" },
    { label: "Male Clients", value: dashboard.male_clients, icon: Mars, tone: "bg-blue-50 text-blue-700" },
    { label: "Female Clients", value: dashboard.female_clients, icon: Venus, tone: "bg-pink-50 text-pink-700" },
    { label: "Generated QR Codes", value: dashboard.qr_codes, icon: QrCode, tone: "bg-amber-50 text-amber-700" },
    { label: "Registered Today", value: dashboard.today_count, icon: CalendarDays, tone: "bg-violet-50 text-violet-700" },
    { label: "Registered This Month", value: dashboard.month_count, icon: CalendarDays, tone: "bg-cyan-50 text-cyan-700" },
    { label: "Registered This Year", value: dashboard.year_count, icon: CalendarDays, tone: "bg-orange-50 text-orange-700" },
    { label: "Selected Period", value: dashboard.selected_count, icon: CalendarDays, tone: "bg-teal-50 text-teal-700" },
  ];

  return (
    <div>
      <div className="mb-7 flex items-center justify-between gap-4">
        <div><p className="text-sm font-semibold text-[#26744d]">Overview</p><h1 className="mt-1 text-3xl font-bold">Dashboard</h1></div>
        <Link href="/dashboard/clients/new" className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white transition-colors hover:bg-[#1d6040]"><Plus size={18} />Add New Client</Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return <div key={card.label} className="rounded-2xl border border-slate-200/70 bg-white p-5"><div className={`grid h-11 w-11 place-items-center rounded-xl ${card.tone}`}><Icon size={21} /></div><p className="mt-5 text-3xl font-bold">{card.value}</p><p className="mt-1 text-sm text-slate-500">{card.label}</p></div>;
        })}
      </div>
      <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200/70 bg-white">
        <div className="flex flex-col gap-4 border-b px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center justify-between gap-4">
            <div><h2 className="font-bold">Recently Registered</h2><p className="mt-1 text-xs text-slate-500">{dashboard.selected_count} clients in the selected period</p></div>
            <Link href="/dashboard/clients" className="shrink-0 text-sm font-bold text-[#26744d]">View all</Link>
          </div>
          <DashboardDateFilter key={`${period}:${dashboard.selected_date}`} period={period} selectedDate={dashboard.selected_date} todayDate={dashboard.today_date} />
        </div>
        {recentClients.length === 0
          ? <div className="grid min-h-52 place-items-center px-5 text-center"><div><Users className="mx-auto text-slate-300" size={34} /><p className="mt-3 font-semibold">{dashboard.total_clients === 0 ? "No clients yet" : "No clients in this period"}</p>{dashboard.total_clients === 0 && <Link href="/dashboard/clients/new" className="mt-2 inline-block text-sm font-bold text-[#26744d]">Register your first client</Link>}</div></div>
          : <div className="divide-y">{recentClients.map((client) => <Link href={`/dashboard/clients/${client.id}`} key={client.id} className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-slate-50"><div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-emerald-100 font-bold text-[#26744d]">{client.profileImageUrl ? <Image src={client.profileImageUrl} alt="" width={44} height={44} unoptimized loading="lazy" className="h-full w-full object-cover" /> : client.full_name.charAt(0)}</div><div className="min-w-0 flex-1"><p className="truncate font-semibold">{client.full_name}</p><p className="mt-1 text-xs text-slate-500">{client.contact_number} · {client.gender}</p></div><time className="shrink-0 text-xs text-slate-400">{new Date(client.created_at).toLocaleDateString("en-PH", { timeZone: "Asia/Manila" })}</time></Link>)}</div>}
      </section>
    </div>
  );
}
