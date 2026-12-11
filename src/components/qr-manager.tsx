"use client";

import { useEffect, useState } from "react";
import { Copy, Download, Printer, RefreshCw, Ban } from "lucide-react";
import QRCode from "qrcode";
import { createBrowserSupabase } from "@/lib/supabase/browser";

export function QRManager({ clientId, token, name }: { clientId: string; token: string; name: string }) {
  const [dataUrl, setDataUrl] = useState("");
  const [currentToken, setCurrentToken] = useState(token);
  const [active, setActive] = useState(true);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");
  const url = appUrl
    ? `${appUrl}/qr/${currentToken}`
    : typeof window === "undefined"
      ? ""
      : `${window.location.origin}/qr/${currentToken}`;

  useEffect(() => {
    if (currentToken && url) QRCode.toDataURL(url, { width: 520, margin: 2 }).then(setDataUrl);
  }, [currentToken, url]);

  async function regenerate() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const nextToken = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const supabase = createBrowserSupabase();
    const { error } = await supabase.from("qr_tokens").update({ token: nextToken, active: true, updated_at: new Date().toISOString() }).eq("client_id", clientId);
    if (error) return alert(error.message);
    setCurrentToken(nextToken);
    setActive(true);
  }

  async function revoke() {
    if (!window.confirm("Revoke this QR code? It will stop opening the public client page.")) return;
    const supabase = createBrowserSupabase();
    const { error } = await supabase.from("qr_tokens").update({ active: false, updated_at: new Date().toISOString() }).eq("client_id", clientId);
    if (error) return alert(error.message);
    setActive(false);
  }

  function download() {
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `${name.replace(/[^a-z0-9]/gi, "-")}-QR.png`;
    link.click();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <div className="rounded-2xl border bg-slate-50 p-4">{dataUrl ? <img src={dataUrl} alt={`QR code for ${name}`} className="aspect-square w-full rounded-xl bg-white" /> : <div className="aspect-square rounded-xl bg-slate-100" />}</div>
      <div>
        <div className="mb-4 flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${active ? "bg-emerald-500" : "bg-red-500"}`} /><p className="text-sm font-bold">{active ? "QR Code Active" : "QR Code Revoked"}</p></div>
        <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">QR Code URL</label>
        <div className="mt-2 flex rounded-xl border bg-slate-50"><input readOnly value={url} className="h-11 min-w-0 flex-1 bg-transparent px-3 text-sm" /><button onClick={() => navigator.clipboard.writeText(url)} className="rounded-r-xl border-l px-3 text-slate-500"><Copy size={17} /></button></div>
        <div className="mt-5 flex flex-wrap gap-2"><button onClick={download} className="flex h-10 items-center rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white"><Download size={16} className="mr-2" />Download</button><button onClick={() => window.print()} className="flex h-10 items-center rounded-xl border px-4 text-sm font-bold"><Printer size={16} className="mr-2" />Print</button><button onClick={regenerate} className="flex h-10 items-center rounded-xl border px-4 text-sm font-bold"><RefreshCw size={16} className="mr-2" />Regenerate</button>{active && <button onClick={revoke} className="flex h-10 items-center rounded-xl border border-red-200 px-4 text-sm font-bold text-red-600"><Ban size={16} className="mr-2" />Revoke</button>}</div>
      </div>
    </div>
  );
}
