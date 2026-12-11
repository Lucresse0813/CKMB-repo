"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  LoaderCircle,
  Pencil,
  QrCode,
  Search,
  Trash2,
} from "lucide-react";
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

type ClientsTableProps = {
  clients: Client[];
  total: number;
  page: number;
  pageSize: number;
  initialQuery: string;
  initialGender: string;
  initialSort: string;
};

export function ClientsTable({
  clients,
  total,
  page,
  pageSize,
  initialQuery,
  initialGender,
  initialSort,
}: ClientsTableProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState(initialQuery);
  const [gender, setGender] = useState(initialGender);
  const [sort, setSort] = useState(initialSort);
  const [isPending, startTransition] = useTransition();
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const navigate = useCallback((nextPage: number) => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (gender !== "All") params.set("gender", gender);
    if (sort !== "newest") params.set("sort", sort);
    params.set("page", String(nextPage));
    const search = params.toString();
    startTransition(() => {
      router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
    });
  }, [gender, pathname, query, router, sort]);

  useEffect(() => {
    if (query === initialQuery && gender === initialGender && sort === initialSort) return;
    const timer = window.setTimeout(() => navigate(1), 300);
    return () => window.clearTimeout(timer);
  }, [gender, initialGender, initialQuery, initialSort, navigate, query, sort]);

  async function removeClient(client: Client) {
    if (!window.confirm(`Delete ${client.full_name}? This cannot be undone.`)) return;
    setError("");
    setDeletingId(client.id);
    try {
      const supabase = createBrowserSupabase();
      const { error: deleteError } = await supabase.from("clients").delete().eq("id", client.id);
      if (deleteError) throw deleteError;
      if (clients.length === 1 && page > 1) navigate(page - 1);
      else router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : typeof caught === "object" &&
              caught !== null &&
              "message" in caught &&
              typeof caught.message === "string"
            ? caught.message
            : "Could not delete the client.",
      );
    } finally {
      setDeletingId("");
    }
  }

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 md:flex-row">
        <div className="flex h-11 flex-1 items-center rounded-xl border border-slate-200 bg-white px-3 focus-within:border-[#26744d]">
          <Search size={18} className="shrink-0 text-slate-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name or contact number"
            aria-label="Search clients by name or contact number"
            className="h-full w-full border-0 bg-transparent px-3 text-sm outline-none"
          />
          {isPending && <LoaderCircle size={17} className="animate-spin text-[#26744d]" />}
        </div>
        <select
          value={gender}
          onChange={(event) => setGender(event.target.value)}
          aria-label="Filter by gender"
          className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"
        >
          <option>All</option>
          <option>Male</option>
          <option>Female</option>
        </select>
        <select
          value={sort}
          onChange={(event) => setSort(event.target.value)}
          aria-label="Sort registration date"
          className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </div>
      {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <div className={`overflow-hidden rounded-2xl border border-slate-200/70 bg-white transition-opacity ${isPending ? "opacity-60" : ""}`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b bg-slate-50/70 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-4">Profile</th>
                <th className="px-5 py-4">Full Name</th>
                <th className="px-5 py-4">Contact</th>
                <th className="px-5 py-4">Gender</th>
                <th className="px-5 py-4">Address</th>
                <th className="px-5 py-4">Registered</th>
                <th className="px-5 py-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {clients.map((client) => (
                <tr key={client.id} className="transition-colors hover:bg-slate-50/60">
                  <td className="px-5 py-4">
                    <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-100 font-bold text-[#26744d]">
                      {client.full_name.charAt(0)}
                    </div>
                  </td>
                  <td className="px-5 py-4 font-semibold">{client.full_name}</td>
                  <td className="px-5 py-4">{client.contact_number}</td>
                  <td className="px-5 py-4">{client.gender}</td>
                  <td className="max-w-[220px] truncate px-5 py-4 text-slate-500">{client.address}</td>
                  <td className="px-5 py-4 text-slate-500">{new Date(client.created_at).toLocaleDateString()}</td>
                  <td className="px-5 py-4">
                    <div className="flex gap-1">
                      <Link title="View Profile" href={`/dashboard/clients/${client.id}`} className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100"><Eye size={17} /></Link>
                      <Link title="Edit" href={`/dashboard/clients/${client.id}/edit`} className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100"><Pencil size={17} /></Link>
                      <Link title="View QR Code" href={`/dashboard/clients/${client.id}`} className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100"><QrCode size={17} /></Link>
                      <button title="Delete" onClick={() => removeClient(client)} disabled={deletingId === client.id} className="rounded-lg p-2 text-red-500 transition-colors hover:bg-red-50 disabled:opacity-50"><Trash2 size={17} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {clients.length === 0 && <div className="grid min-h-48 place-items-center text-slate-500">No matching clients found</div>}
        <div className="flex items-center justify-between border-t px-5 py-4 text-xs text-slate-500">
          <span>{total} records</span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page === 1 || isPending} onClick={() => navigate(page - 1)} className="rounded-lg border p-2 transition-colors hover:bg-slate-50 disabled:opacity-40"><ChevronLeft size={16} /></button>
            <span>Page {page} of {pageCount}</span>
            <button type="button" disabled={page >= pageCount || isPending} onClick={() => navigate(page + 1)} className="rounded-lg border p-2 transition-colors hover:bg-slate-50 disabled:opacity-40"><ChevronRight size={16} /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
