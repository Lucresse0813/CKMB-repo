"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Eye, Pencil, Trash2, QrCode, ChevronLeft, ChevronRight } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase/browser";

type Client = {
  id: string;
  full_name: string;
  contact_number: string;
  gender: string;
  address: string;
  profile_url: string | null;
  created_at: string;
};

export function ClientsTable({ initialClients }: { initialClients: Client[] }) {
  const [clients, setClients] = useState(initialClients);
  const [query, setQuery] = useState("");
  const [gender, setGender] = useState("All");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const filtered = useMemo(() => {
    const result = clients.filter((client) =>
      (client.full_name.toLowerCase().includes(query.toLowerCase()) || client.contact_number.includes(query)) &&
      (gender === "All" || client.gender === gender),
    );
    return [...result].sort((a, b) => sort === "newest"
      ? new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      : new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }, [clients, query, gender, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);

  async function removeClient(client: Client) {
    if (!window.confirm(`Delete ${client.full_name}? This cannot be undone.`)) return;
    const supabase = createBrowserSupabase();
    const { error } = await supabase.from("clients").delete().eq("id", client.id);
    if (error) { alert(error.message); return; }
    setClients((items) => items.filter((item) => item.id !== client.id));
  }

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 md:flex-row">
        <div className="flex h-11 flex-1 items-center rounded-xl border border-slate-200 bg-white px-3"><Search size={18} className="text-slate-400" /><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search name or contact number" className="h-full w-full border-0 bg-transparent px-3 text-sm outline-none" /></div>
        <select value={gender} onChange={(event) => { setGender(event.target.value); setPage(1); }} className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"><option>All</option><option>Male</option><option>Female</option></select>
        <select value={sort} onChange={(event) => setSort(event.target.value)} className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select>
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b bg-slate-50/70 text-xs uppercase tracking-wider text-slate-500"><tr><th className="px-5 py-4">Profile</th><th className="px-5 py-4">Full Name</th><th className="px-5 py-4">Contact</th><th className="px-5 py-4">Gender</th><th className="px-5 py-4">Address</th><th className="px-5 py-4">Registered</th><th className="px-5 py-4">Actions</th></tr></thead>
            <tbody className="divide-y">{visible.map((client) => <tr key={client.id} className="hover:bg-slate-50/60"><td className="px-5 py-4"><div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-100 font-bold text-[#26744d]">{client.full_name.charAt(0)}</div></td><td className="px-5 py-4 font-semibold">{client.full_name}</td><td className="px-5 py-4">{client.contact_number}</td><td className="px-5 py-4">{client.gender}</td><td className="max-w-[220px] truncate px-5 py-4 text-slate-500">{client.address}</td><td className="px-5 py-4 text-slate-500">{new Date(client.created_at).toLocaleDateString()}</td><td className="px-5 py-4"><div className="flex gap-1"><Link title="View Profile" href={`/dashboard/clients/${client.id}`} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><Eye size={17} /></Link><Link title="Edit" href={`/dashboard/clients/${client.id}/edit`} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><Pencil size={17} /></Link><Link title="View QR Code" href={`/dashboard/clients/${client.id}`} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><QrCode size={17} /></Link><button title="Delete" onClick={() => removeClient(client)} className="rounded-lg p-2 text-red-500 hover:bg-red-50"><Trash2 size={17} /></button></div></td></tr>)}</tbody>
          </table>
        </div>
        {visible.length === 0 && <div className="grid min-h-48 place-items-center text-slate-500">No matching clients found</div>}
        <div className="flex items-center justify-between border-t px-5 py-4 text-xs text-slate-500"><span>{filtered.length} records</span><div className="flex items-center gap-2"><button disabled={page === 1} onClick={() => setPage((value) => value - 1)} className="rounded-lg border p-2 disabled:opacity-40"><ChevronLeft size={16} /></button><span>Page {page} of {pages}</span><button disabled={page === pages} onClick={() => setPage((value) => value + 1)} className="rounded-lg border p-2 disabled:opacity-40"><ChevronRight size={16} /></button></div></div>
      </div>
    </div>
  );
}
