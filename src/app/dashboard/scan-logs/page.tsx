import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";

type SearchParams = Record<string, string | string[] | undefined>;
type FilterOption = { id: string; name: string; active?: boolean };
type FilterOptions = { checkpoints: FilterOption[]; personnel: FilterOption[] };
type ScanLog = {
  id: string;
  client_id: string | null;
  client_name: string | null;
  qr_code_id: string | null;
  checkpoint_name: string | null;
  checkpoint_location: string | null;
  scanned_by: string;
  scanned_by_name: string;
  scanned_at: string;
  scan_status: "successful" | "invalid" | "already_recorded";
};
type ScanLogResponse = { total: number; page: number; page_size: number; rows: ScanLog[] };

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function validUuid(value: string | undefined) {
  return value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : null;
}

function validDate(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? null : value;
}

function queryString(params: SearchParams, nextPage: number) {
  const query = new URLSearchParams();
  for (const key of ["search", "checkpoint", "personnel", "status", "from", "to", "scan"]) {
    const value = first(params[key]);
    if (value) query.set(key, value);
  }
  query.set("page", String(nextPage));
  return query.toString();
}

function statusLabel(status: ScanLog["scan_status"]) {
  if (status === "successful") return "Successful";
  if (status === "already_recorded") return "Already recorded";
  return "Invalid";
}

function statusStyle(status: ScanLog["scan_status"]) {
  if (status === "successful") return "bg-emerald-50 text-emerald-700";
  if (status === "already_recorded") return "bg-amber-50 text-amber-800";
  return "bg-red-50 text-red-700";
}

export default async function ScanLogsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const search = (first(params.search) || "").trim().slice(0, 120);
  const checkpointId = validUuid(first(params.checkpoint));
  const personnelId = validUuid(first(params.personnel));
  const scanId = validUuid(first(params.scan));
  const statusValue = first(params.status);
  const status = statusValue === "successful" || statusValue === "invalid" || statusValue === "already_recorded"
    ? statusValue
    : null;
  const from = validDate(first(params.from));
  const to = validDate(first(params.to));
  const requestedPage = Number.parseInt(first(params.page) || "1", 10);
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 1_000_000) : 1;
  const supabase = await createServerSupabase();

  const [{ data: optionsData, error: optionsError }, { data: logsData, error: logsError }] = await Promise.all([
    supabase.rpc("get_admin_scan_filter_options"),
    supabase.rpc("get_admin_qr_scan_logs", {
      p_search: search || null,
      p_checkpoint_id: checkpointId,
      p_scanned_by: personnelId,
      p_status: status,
      p_from: from,
      p_to: to,
      p_scan_id: scanId,
      p_page: page,
      p_page_size: 25,
    }),
  ]);
  if (optionsError) throw optionsError;
  if (logsError) throw logsError;

  const options = optionsData as FilterOptions;
  const result = logsData as ScanLogResponse;
  const totalPages = Math.max(1, Math.ceil(result.total / result.page_size));
  const dateRangeError = Boolean(from && to && from > to);
  const selectedScan = scanId ? result.rows.find((row) => row.id === scanId) : null;

  return (
    <div>
      <div className="mb-7">
        <p className="text-sm font-semibold text-[#26744d]">Checkpoint activity</p>
        <h1 className="mt-1 text-3xl font-bold">QR Code Scanning Logs</h1>
      </div>

      {selectedScan && (
        <section className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-bold">{selectedScan.client_name || "Invalid or unavailable client"} · {statusLabel(selectedScan.scan_status)}</p>
              <p className="mt-1 text-sm text-slate-600">
                {selectedScan.checkpoint_name || "Unknown checkpoint"}{selectedScan.checkpoint_location ? `, ${selectedScan.checkpoint_location}` : ""} · {selectedScan.scanned_by_name} ·{" "}
                {new Date(selectedScan.scanned_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}
              </p>
            </div>
            {selectedScan.client_id && (
              <Link href={`/dashboard/clients/${selectedScan.client_id}`} className="rounded-lg bg-[#26744d] px-3 py-2 text-center text-sm font-bold text-white">
                View client profile
              </Link>
            )}
          </div>
        </section>
      )}

      <form method="get" className="mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        {scanId && <input type="hidden" name="scan" value={scanId} />}
        <label className="text-xs font-semibold text-slate-600">Search client or QR Code ID
          <input name="search" defaultValue={search} maxLength={120} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" placeholder="Name or identifier" />
        </label>
        <label className="text-xs font-semibold text-slate-600">Checkpoint
          <select name="checkpoint" defaultValue={checkpointId || ""} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm">
            <option value="">All checkpoints</option>
            {options.checkpoints.map((item) => <option key={item.id} value={item.id}>{item.name}{item.active ? "" : " (inactive)"}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">Scanned by
          <select name="personnel" defaultValue={personnelId || ""} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm">
            <option value="">All personnel</option>
            {options.personnel.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">Status
          <select name="status" defaultValue={status || ""} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm">
            <option value="">All statuses</option>
            <option value="successful">Successful</option>
            <option value="invalid">Invalid</option>
            <option value="already_recorded">Already recorded</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">From date
          <input type="date" name="from" defaultValue={from || ""} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
        </label>
        <label className="text-xs font-semibold text-slate-600">To date
          <input type="date" name="to" defaultValue={to || ""} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
        </label>
        <div className="flex items-end gap-2 sm:col-span-2">
          <button className="h-10 rounded-lg bg-[#26744d] px-4 text-sm font-bold text-white">Apply filters</button>
          <Link href="/dashboard/scan-logs" className="flex h-10 items-center rounded-lg border px-4 text-sm font-semibold">Clear</Link>
        </div>
      </form>

      {dateRangeError && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          The start date must be on or before the end date.
        </p>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-2 border-b px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="font-bold">Scan history</h2><p className="mt-1 text-xs text-slate-500">{result.total} matching records · newest first</p></div>
          <p className="text-xs text-slate-500">Timestamps shown in Asia/Manila time</p>
        </div>
        {result.rows.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Client Name</th>
                    <th className="px-4 py-3">QR Code ID</th>
                    <th className="px-4 py-3">Checkpoint</th>
                    <th className="px-4 py-3">Scanned By</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {result.rows.map((row) => {
                    const date = new Date(row.scanned_at);
                    return (
                      <tr key={row.id} className={row.id === scanId ? "bg-emerald-50" : ""}>
                        <td className="whitespace-nowrap px-4 py-3">{date.toLocaleDateString("en-PH", { timeZone: "Asia/Manila" })}</td>
                        <td className="whitespace-nowrap px-4 py-3">{date.toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" })}</td>
                        <td className="px-4 py-3 font-semibold">{row.client_name || "—"}</td>
                        <td className="max-w-[200px] break-all px-4 py-3 font-mono text-xs text-slate-500">{row.qr_code_id || "—"}</td>
                        <td className="px-4 py-3">{row.checkpoint_name ? `${row.checkpoint_name}${row.checkpoint_location ? `, ${row.checkpoint_location}` : ""}` : "Removed checkpoint"}</td>
                        <td className="px-4 py-3">{row.scanned_by_name}</td>
                        <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusStyle(row.scan_status)}`}>{statusLabel(row.scan_status)}</span></td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Link href={`/dashboard/scan-logs?scan=${row.id}`} className="font-semibold text-[#26744d] hover:underline">Details</Link>
                            {row.client_id && <Link href={`/dashboard/clients/${row.client_id}`} className="font-semibold text-slate-600 hover:underline">Client</Link>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t px-5 py-4">
              <span className="text-sm text-slate-500">Page {result.page} of {totalPages}</span>
              <div className="flex gap-2">
                {result.page > 1 && <Link href={`/dashboard/scan-logs?${queryString(params, result.page - 1)}`} className="rounded-lg border px-3 py-2 text-sm font-semibold">Previous</Link>}
                {result.page < totalPages && <Link href={`/dashboard/scan-logs?${queryString(params, result.page + 1)}`} className="rounded-lg border px-3 py-2 text-sm font-semibold">Next</Link>}
              </div>
            </div>
          </>
        ) : (
          <div className="grid min-h-48 place-items-center px-5 text-center">
            <div><p className="font-semibold">No scan records found</p><p className="mt-1 text-sm text-slate-500">Successful, invalid, and repeated scans will appear here.</p></div>
          </div>
        )}
      </section>
    </div>
  );
}
