"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, LoaderCircle, X } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase/browser";

type ScanNotification = {
  notification_id: string;
  scan_log_id: string;
  created_at: string;
  read_at: string | null;
  client_id: string | null;
  client_name: string | null;
  qr_code_id: string | null;
  checkpoint_name: string;
  checkpoint_location: string;
  scanned_by_name: string;
  scanned_at: string;
};

function messageFrom(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "Notifications could not be loaded.";
}

export function NotificationBell({ userId }: { userId: string }) {
  const router = useRouter();
  const [notifications, setNotifications] = useState<ScanNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const fetchNotifications = useCallback(async () => {
    const supabase = createBrowserSupabase();
    const [{ data: items, error: itemsError }, { data: count, error: countError }] = await Promise.all([
      supabase.rpc("get_admin_qr_scan_notifications", { p_limit: 20 }),
      supabase.rpc("get_admin_qr_scan_unread_count"),
    ]);
    if (itemsError) throw itemsError;
    if (countError) throw countError;
    return {
      notifications: (items || []) as ScanNotification[],
      unreadCount: Number(count || 0),
    };
  }, []);

  useEffect(() => {
    let active = true;
    const refresh = () => fetchNotifications()
      .then(({ notifications: nextNotifications, unreadCount: nextUnreadCount }) => {
        if (!active) return;
        setNotifications(nextNotifications);
        setUnreadCount(nextUnreadCount);
        setError("");
      })
      .catch((caught: unknown) => {
        if (active) setError(messageFrom(caught));
      });
    void refresh();

    const supabase = createBrowserSupabase();
    const channel = supabase
      .channel(`admin-notifications-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "qr_scan_notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        refresh,
      )
      .subscribe();
    const pollingTimer = window.setInterval(() => void refresh(), 30_000);

    return () => {
      active = false;
      window.clearInterval(pollingTimer);
      void supabase.removeChannel(channel);
    };
  }, [fetchNotifications, userId]);

  async function openNotification(notification: ScanNotification) {
    setBusyId(notification.notification_id);
    setError("");
    try {
      if (!notification.read_at) {
        const { data, error: markError } = await createBrowserSupabase().rpc(
          "mark_admin_qr_scan_notification_read",
          { p_notification_id: notification.notification_id },
        );
        if (markError) throw markError;
        if (!data) throw new Error("The notification could not be marked as read.");
        setNotifications((current) =>
          current.map((item) =>
            item.notification_id === notification.notification_id
              ? { ...item, read_at: new Date().toISOString() }
              : item,
          ),
        );
        setUnreadCount((current) => Math.max(0, current - 1));
      }
      setOpen(false);
      router.push(`/dashboard/scan-logs?scan=${encodeURIComponent(notification.scan_log_id)}`);
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={open}
        className="relative grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50"
      >
        <Bell size={19} />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-50 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <div><p className="font-bold">QR scan notifications</p><p className="text-xs text-slate-500">{unreadCount} unread</p></div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close notifications" className="rounded-lg p-2 text-slate-500 hover:bg-slate-50">
              <X size={17} />
            </button>
          </div>
          {error && <p role="alert" className="m-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          {notifications.length ? (
            <ul className="max-h-[min(65vh,460px)] overflow-y-auto divide-y">
              {notifications.map((notification) => (
                <li key={notification.notification_id}>
                  <button
                    type="button"
                    onClick={() => void openNotification(notification)}
                    disabled={Boolean(busyId)}
                    className={`w-full px-4 py-3 text-left transition-colors hover:bg-slate-50 disabled:opacity-60 ${notification.read_at ? "" : "bg-emerald-50/60"}`}
                  >
                    <span className="flex items-start gap-3">
                      <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${notification.read_at ? "bg-slate-200" : "bg-emerald-600"}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">{notification.client_name || "Unknown client"} · {notification.checkpoint_name}</span>
                        <span className="mt-1 block truncate text-xs text-slate-500">{notification.checkpoint_location}</span>
                        <span className="mt-1 block break-all text-xs text-slate-600">
                          {notification.scanned_by_name} · QR Code ID: {notification.qr_code_id || "unknown"}
                        </span>
                        <time className="mt-1 block text-xs text-slate-400" dateTime={notification.scanned_at}>
                          {new Date(notification.scanned_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}
                        </time>
                      </span>
                      {busyId === notification.notification_id && <LoaderCircle size={16} className="animate-spin text-slate-400" />}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : !error ? (
            <div className="px-4 py-10 text-center text-sm text-slate-500">No successful QR scans yet.</div>
          ) : null}
          <div className="border-t p-3">
            <button type="button" onClick={() => { setOpen(false); router.push("/dashboard/scan-logs"); }} className="w-full rounded-lg px-3 py-2 text-sm font-bold text-[#26744d] hover:bg-emerald-50">
              View all scan logs
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
