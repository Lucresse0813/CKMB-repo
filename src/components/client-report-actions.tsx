"use client";

import { useState, type FormEvent } from "react";
import { Download, Eye, LoaderCircle, Mail } from "lucide-react";

const DEFAULT_SUBJECT = "DENR CENRO Kiamba – Client Information and Forest Product Transportation Details";
const DEFAULT_MESSAGE = `Good day,

Please find attached the Client Information and Forest Product Transportation Details for your reference.

The attached document contains the client's profile, forest product information, transportation details, and supporting documents.

Thank you.

DENR CENRO Kiamba`;

export function ClientReportActions({ clientId }: { clientId: string }) {
  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState(DEFAULT_SUBJECT);
  const [message, setMessage] = useState(DEFAULT_MESSAGE);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "warning" | "error"; text: string } | null>(null);
  const reportUrl = `/api/admin/clients/${encodeURIComponent(clientId)}/report`;

  async function sendEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/clients/${encodeURIComponent(clientId)}/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipient, subject, message }),
      });
      const result = await response.json() as { sent?: boolean; message?: string; warning?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "The email could not be sent.");
      setNotice({
        type: result.warning ? "warning" : "success",
        text: result.warning || result.message || "Gmail accepted the email for delivery.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        text: error instanceof Error ? error.message : "The email could not be sent.",
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/70 bg-white p-5 sm:p-6">
      <div>
        <p className="text-sm font-semibold text-[#26744d]">Client Report</p>
        <h2 className="mt-1 text-lg font-bold">PDF and Email</h2>
        <p className="mt-1 text-sm text-slate-600">Generate a printable A4 report with the profile photo and uploaded supporting documents. Combined source files must be 16 MB or smaller.</p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <a
          href={reportUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center rounded-xl bg-[#26744d] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#1d6040]"
        >
          <Eye size={17} className="mr-2" />Generate Client Information PDF
        </a>
        <a
          href={`${reportUrl}?download=1`}
          className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold transition-colors hover:bg-slate-50"
        >
          <Download size={17} className="mr-2" />Download PDF
        </a>
      </div>

      <form onSubmit={sendEmail} className="mt-6 space-y-4 border-t border-slate-100 pt-5">
        <h3 className="font-bold">Send Client Information via Email</h3>
        {notice && (
          <p
            role={notice.type === "error" ? "alert" : "status"}
            className={`rounded-xl border px-4 py-3 text-sm ${
              notice.type === "error"
                ? "border-red-200 bg-red-50 text-red-800"
                : notice.type === "warning"
                  ? "border-amber-200 bg-amber-50 text-amber-900"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            {notice.text}
          </p>
        )}
        <label className="block text-sm font-semibold">
          Email Address
          <input
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            value={recipient}
            onChange={(event) => setRecipient(event.target.value)}
            className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 font-normal outline-none focus:border-[#26744d]"
            placeholder="recipient@example.com"
          />
        </label>
        <label className="block text-sm font-semibold">
          Email Subject
          <input
            type="text"
            maxLength={200}
            required
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3 font-normal outline-none focus:border-[#26744d]"
          />
        </label>
        <label className="block text-sm font-semibold">
          Email Message
          <textarea
            rows={7}
            maxLength={5000}
            required
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-3 font-normal leading-6 outline-none focus:border-[#26744d]"
          />
        </label>
        <button
          type="submit"
          disabled={sending}
          className="inline-flex min-h-11 items-center rounded-xl bg-[#26744d] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#1d6040] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {sending ? <LoaderCircle size={17} className="mr-2 animate-spin" /> : <Mail size={17} className="mr-2" />}
          {sending ? "Sending…" : "Send PDF by Email"}
        </button>
      </form>
    </section>
  );
}
