"use client";

import { useEffect, useState } from "react";
import {
  Ban,
  Check,
  Copy,
  Download,
  LoaderCircle,
  Printer,
  RefreshCw,
} from "lucide-react";
import QRCode from "qrcode";
import Image from "next/image";
import { createBrowserSupabase } from "@/lib/supabase/browser";

function toLocalDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return "The QR code could not be updated.";
}

export function QRManager({
  clientId,
  token,
  name,
  initialActive,
  initialExpiresAt,
}: {
  clientId: string;
  token: string;
  name: string;
  initialActive: boolean;
  initialExpiresAt: string | null;
}) {
  const [dataUrl, setDataUrl] = useState("");
  const [currentToken, setCurrentToken] = useState(token);
  const [active, setActive] = useState(initialActive);
  const [expiresAt, setExpiresAt] = useState(initialExpiresAt);
  const [expirationInput, setExpirationInput] = useState(
    toLocalDateTime(initialExpiresAt),
  );
  const [savingExpiration, setSavingExpiration] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [now, setNow] = useState(0);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");
  const url = appUrl
    ? `${appUrl}/qr/${currentToken}`
    : typeof window === "undefined"
      ? ""
      : `${window.location.origin}/qr/${currentToken}`;
  const expired = expiresAt !== null && new Date(expiresAt).getTime() <= now;
  const status = !active ? "Revoked" : expired ? "Expired" : "Active";
  const canUseQr = active && !expired;

  useEffect(() => {
    const initialTimer = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (currentToken && url) {
      QRCode.toDataURL(url, { width: 520, margin: 2 })
        .then(setDataUrl)
        .catch((error: unknown) => setActionError(errorMessage(error)));
    }
  }, [currentToken, url]);

  async function saveExpiration() {
    setActionError("");
    let nextExpiration: string | null = null;
    if (expirationInput) {
      const date = new Date(expirationInput);
      if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
        setActionError("Choose an expiration date and time in the future.");
        return;
      }
      nextExpiration = date.toISOString();
    }

    setSavingExpiration(true);
    try {
      const supabase = createBrowserSupabase();
      const { data, error } = await supabase
        .from("qr_tokens")
        .update({
          expires_at: nextExpiration,
          updated_at: new Date().toISOString(),
        })
        .eq("client_id", clientId)
        .select("expires_at")
        .single();
      if (error) throw error;
      setExpiresAt(data.expires_at);
      setExpirationInput(toLocalDateTime(data.expires_at));
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setSavingExpiration(false);
    }
  }

  async function regenerate() {
    setActionError("");
    setBusy(true);
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const nextToken = Array.from(bytes, (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");

    try {
      const supabase = createBrowserSupabase();
      const { error } = await supabase
        .from("qr_tokens")
        .update({
          token: nextToken,
          active: true,
          expires_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("client_id", clientId);
      if (error) throw error;
      setCurrentToken(nextToken);
      setActive(true);
      setExpiresAt(null);
      setExpirationInput("");
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!window.confirm("Revoke this QR code? It will stop opening the public client page.")) return;
    setActionError("");
    setBusy(true);
    try {
      const supabase = createBrowserSupabase();
      const { error } = await supabase
        .from("qr_tokens")
        .update({ active: false, updated_at: new Date().toISOString() })
        .eq("client_id", clientId);
      if (error) throw error;
      setActive(false);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!dataUrl || !canUseQr) return;
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `${name.replace(/[^a-z0-9]/gi, "-")}-QR.png`;
    link.click();
  }

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(url);
    } catch (error) {
      setActionError(errorMessage(error));
    }
  }

  const statusTone = !active
    ? "bg-red-50 text-red-700"
    : expired
      ? "bg-amber-50 text-amber-800"
      : "bg-emerald-50 text-emerald-700";

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <div className="rounded-2xl border bg-slate-50 p-4">
        {dataUrl ? (
          <Image
            src={dataUrl}
            alt={`QR code for ${name}`}
            width={520}
            height={520}
            unoptimized
            className={`aspect-square w-full rounded-xl bg-white ${!canUseQr ? "opacity-40 grayscale" : ""}`}
          />
        ) : (
          <div className="aspect-square animate-pulse rounded-xl bg-slate-100" />
        )}
      </div>
      <div className="min-w-0">
        <div className="mb-4 flex items-center gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusTone}`}>
            {status}
          </span>
          {expiresAt && (
            <span className="text-xs text-slate-500">
              {expired ? "Expired" : "Expires"}{" "}
              {new Date(expiresAt).toLocaleString()}
            </span>
          )}
        </div>

        <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          QR Code URL
        </label>
        <div className="mt-2 flex rounded-xl border bg-slate-50">
          <input
            readOnly
            value={url}
            className="h-11 min-w-0 flex-1 bg-transparent px-3 text-sm"
          />
          <button
            type="button"
            onClick={copyUrl}
            aria-label="Copy QR code URL"
            className="rounded-r-xl border-l px-3 text-slate-500 transition-colors hover:bg-slate-100"
          >
            <Copy size={17} />
          </button>
        </div>

        <section className="mt-6 rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-bold">Expiration</h3>
          <p className="mt-1 text-xs text-slate-500">
            Leave blank for no expiration. Time is saved using your local time zone.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="datetime-local"
              value={expirationInput}
              min={now ? toLocalDateTime(new Date(now + 60_000).toISOString()) : undefined}
              onChange={(event) => setExpirationInput(event.target.value)}
              disabled={expired || savingExpiration}
              className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm"
              aria-label="QR expiration date and time"
            />
            <button
              type="button"
              onClick={saveExpiration}
              disabled={savingExpiration || expired}
              className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[#26744d] px-4 text-sm font-bold text-white transition-colors hover:bg-[#1d6040] disabled:opacity-60"
            >
              {savingExpiration ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}
              Save expiry
            </button>
            {expiresAt && !expired && (
              <button
                type="button"
                onClick={() => setExpirationInput("")}
                disabled={savingExpiration}
                className="h-10 rounded-lg border px-3 text-sm font-semibold transition-colors hover:bg-slate-50 disabled:opacity-60"
              >
                Clear
              </button>
            )}
          </div>
          {expired && (
            <p className="mt-2 text-xs font-medium text-amber-800">
              This code has expired. Regenerate it before setting a new expiry.
            </p>
          )}
        </section>

        {actionError && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {actionError}
          </p>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={download}
            disabled={!dataUrl || !canUseQr}
            className="flex h-10 items-center rounded-xl bg-[#26744d] px-4 text-sm font-bold text-white transition-colors hover:bg-[#1d6040] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download size={16} className="mr-2" />
            Download
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!canUseQr}
            className="flex h-10 items-center rounded-xl border px-4 text-sm font-bold transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Printer size={16} className="mr-2" />
            Print
          </button>
          <button
            type="button"
            onClick={regenerate}
            disabled={busy}
            className="flex h-10 items-center rounded-xl border px-4 text-sm font-bold transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            {busy ? <LoaderCircle size={16} className="mr-2 animate-spin" /> : <RefreshCw size={16} className="mr-2" />}
            Regenerate
          </button>
          {active && (
            <button
              type="button"
              onClick={revoke}
              disabled={busy}
              className="flex h-10 items-center rounded-xl border border-red-200 px-4 text-sm font-bold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
            >
              <Ban size={16} className="mr-2" />
              Revoke
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
