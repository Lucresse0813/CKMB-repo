"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  UserPlus,
  QrCode,
  Settings,
  LogOut,
  Menu,
  X,
  ScanLine,
  MapPin,
  ShieldCheck,
  History,
} from "lucide-react";
import { useEffect, useState } from "react";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { NotificationBell } from "@/components/notification-bell";
import { SessionMonitor } from "@/components/session-monitor";

const nav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/clients", label: "Client Profiles", icon: Users },
  { href: "/dashboard/clients/new", label: "Add New Client", icon: UserPlus },
  { href: "/dashboard/qr", label: "QR Codes", icon: QrCode },
  { href: "/checkpoint", label: "Checkpoint Scanner", icon: ScanLine },
  { href: "/dashboard/scan-logs", label: "QR Scanning Logs", icon: History },
  { href: "/dashboard/checkpoints", label: "Checkpoints", icon: MapPin },
  { href: "/dashboard/staff", label: "Staff & Access", icon: ShieldCheck },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

export function DashboardShell({ children, email, userId }: { children: React.ReactNode; email?: string; userId: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [realtimeUnavailable, setRealtimeUnavailable] = useState(false);

  useEffect(() => {
    const supabase = createBrowserSupabase();
    let refreshTimer: number | undefined;
    const refresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => router.refresh(), 150);
    };
    const channel = supabase
      .channel("admin-shared-records")
      .on("postgres_changes", { event: "*", schema: "public", table: "clients" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "client_documents" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "qr_tokens" }, refresh)
      .subscribe((status) => {
        setRealtimeUnavailable(status === "CHANNEL_ERROR" || status === "TIMED_OUT");
      });

    return () => {
      window.clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [router, userId]);

  async function logout() {
    await createBrowserSupabase().auth.signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#f3f6f4] text-slate-900">
      <SessionMonitor userId={userId} role="admin" />
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col bg-[#174d35] text-white transition-transform lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex h-20 items-center gap-3 px-6">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-[10px] font-bold">DENR</div>
          <div><p className="text-sm font-bold">CENRO Kiamba</p><p className="text-xs text-emerald-100/60">Client Management</p></div>
          <button onClick={() => setOpen(false)} className="ml-auto lg:hidden"><X size={20} /></button>
        </div>
        <nav className="mt-4 flex-1 space-y-1 overflow-y-auto px-3">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = item.href === "/dashboard" ? pathname === item.href : pathname.startsWith(item.href);
            return <Link key={item.href} href={item.href} onClick={() => setOpen(false)} className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold ${active ? "bg-white text-[#174d35] shadow-sm" : "text-emerald-50/75 hover:bg-white/10"}`}><Icon size={18} />{item.label}</Link>;
          })}
        </nav>
        <div className="border-t border-white/10 p-4">
          <p className="mb-3 truncate px-2 text-xs text-emerald-100/60">{email}</p>
          <button onClick={logout} className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-emerald-50/75 hover:bg-white/10"><LogOut size={18} />Logout</button>
        </div>
      </aside>
      {open && <button aria-label="Close menu" onClick={() => setOpen(false)} className="fixed inset-0 z-30 bg-slate-950/30 lg:hidden" />}
      <div className="lg:pl-[260px]">
        <header className="sticky top-0 z-20 flex h-20 items-center border-b border-slate-200/70 bg-white/90 px-5 backdrop-blur lg:px-8">
          <button onClick={() => setOpen(true)} className="mr-3 rounded-lg border p-2 lg:hidden"><Menu size={20} /></button>
          <div><p className="text-xs font-semibold uppercase tracking-[.18em] text-[#26744d]">Administrative Portal</p><p className="mt-1 font-bold">DENR CENRO Kiamba</p></div>
          <div className="ml-auto flex items-center gap-3">
            <NotificationBell userId={userId} />
            {realtimeUnavailable && <button type="button" onClick={() => router.refresh()} className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800" role="status">Live updates unavailable · Refresh</button>}
          </div>
        </header>
        <main className="p-5 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
