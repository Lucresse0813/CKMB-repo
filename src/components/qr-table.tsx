"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Eye } from "lucide-react";

type QRRow = {
  id: string;
  name: string;
  token: string | null;
  active: boolean;
  expiresAt: string | null;
};

export function QRTable({
  rows,
  appUrl,
}: {
  rows: QRRow[];
  appUrl: string;
}) {
  const [now, setNow] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setNow(Date.now()), 0);
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, []);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-5 py-4">Client</th>
              <th className="px-5 py-4">Status</th>
              <th className="px-5 py-4">Expires</th>
              <th className="px-5 py-4">Public URL</th>
              <th className="px-5 py-4">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => {
              const expired = Boolean(
                row.expiresAt && now && new Date(row.expiresAt).getTime() <= now,
              );
              const status = !row.active
                ? "Revoked"
                : expired
                  ? "Expired"
                  : "Active";
              const tone =
                status === "Active"
                  ? "bg-emerald-50 text-emerald-700"
                  : status === "Expired"
                    ? "bg-amber-50 text-amber-800"
                    : "bg-red-50 text-red-700";

              return (
                <tr key={row.id}>
                  <td className="px-5 py-4 font-semibold">{row.name}</td>
                  <td className="px-5 py-4">
                    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${tone}`}>
                      <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-current" />
                      {status}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-slate-500">
                    {row.expiresAt ? new Date(row.expiresAt).toLocaleString() : "No expiry"}
                  </td>
                  <td className="max-w-[340px] truncate px-5 py-4 text-slate-500">
                    {row.token ? `${appUrl}/qr/${row.token}` : "Not generated"}
                  </td>
                  <td className="px-5 py-4">
                    <Link
                      href={`/dashboard/clients/${row.id}`}
                      className="flex h-9 items-center rounded-lg border px-3 text-xs font-bold transition-colors hover:bg-slate-50"
                    >
                      <Eye size={15} className="mr-2" />
                      Manage QR
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && (
        <div className="grid h-48 place-items-center text-slate-500">No QR codes generated</div>
      )}
    </div>
  );
}
