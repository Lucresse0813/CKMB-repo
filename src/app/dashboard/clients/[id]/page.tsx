import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { QRManager } from "@/components/qr-manager";
import { Pencil } from "lucide-react";
import { FilePreview } from "@/components/file-preview";
import Image from "next/image";
import { getPublicAppUrl } from "@/lib/public-app-url";
import { isMissingStorageObject } from "@/lib/storage-errors";
import { ClientReportActions } from "@/components/client-report-actions";

export default async function ClientDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: client, error: clientError } = await supabase.from("clients").select("*").eq("id", id).single();
  if (clientError && clientError.code !== "PGRST116") throw clientError;
  if (!client) return <div className="rounded-2xl border bg-white p-8 text-center">Client not found.</div>;
  const [
    { data: token, error: tokenError },
    { data: documents, error: documentsError },
    { data: activity, error: activityError },
    { data: emailActivity, error: emailActivityError },
  ] = await Promise.all([
    supabase.from("qr_tokens").select("token, active, expires_at").eq("client_id", id).maybeSingle(),
    supabase.from("client_documents").select("*").eq("client_id", id).order("created_at", { ascending: false }),
    supabase.from("client_activity_log").select("id, actor_id, actor_name, action, created_at").eq("client_id", id).order("created_at", { ascending: false }).limit(10),
    supabase.from("client_email_activity_log").select("id, recipient_email, subject, status, attempted_at, error_code").eq("client_id", id).order("attempted_at", { ascending: false }).limit(10),
  ]);
  if (tokenError) throw tokenError;
  if (documentsError) throw documentsError;
  if (activityError) throw activityError;
  if (emailActivityError) throw emailActivityError;

  let profileUrl = "";
  let profileFileMissing = false;
  if (client.profile_url) {
    const { data, error } = await supabase.storage.from("client-files").createSignedUrl(client.profile_url, 3600);
    if (error) {
      if (!isMissingStorageObject(error)) throw error;
      profileFileMissing = true;
    } else {
      profileUrl = data.signedUrl;
    }
  }
  const documentLinks = await Promise.all((documents || []).map(async (document) => {
    const [{ data: preview, error: previewError }, { data: download, error: downloadError }] = await Promise.all([
      supabase.storage.from("client-files").createSignedUrl(document.file_path, 3600),
      supabase.storage.from("client-files").createSignedUrl(document.file_path, 3600, { download: document.name }),
    ]);
    if (previewError && !isMissingStorageObject(previewError)) throw previewError;
    if (downloadError && !isMissingStorageObject(downloadError)) throw downloadError;
    const unavailable = Boolean(previewError || downloadError);
    return {
      ...document,
      previewUrl: previewError ? "" : preview.signedUrl,
      downloadUrl: downloadError ? "" : download.signedUrl,
      unavailable,
    };
  }));

  const quantity = client.quantity ?? client.total_board_feet;
  const unitLabel = client.measurement_unit === "M3" ? "Cubic Meter (m³)" : "Board Feet (BF)";
  const field = (label: string, value: string | null | undefined) => (
    <div>
      <dt className="text-xs font-semibold uppercase text-slate-600">{label}</dt>
      <dd className="mt-1 break-words font-semibold text-slate-950">{value || "Not recorded"}</dd>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="mb-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#26744d]">Client Profile</p>
          <h1 className="mt-1 break-words text-2xl font-bold sm:text-3xl">{client.full_name}</h1>
        </div>
        <Link href={`/dashboard/clients/${id}/edit`} className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl border px-4 text-sm font-bold">
          <Pencil size={17} className="mr-2" />Edit Profile
        </Link>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[320px_1fr]">
        <section className="rounded-2xl border border-slate-200/70 bg-white p-6">
          <h2 className="mb-5 text-lg font-bold">Client Personal Information</h2>
          <div className="mx-auto grid h-40 w-40 place-items-center overflow-hidden rounded-2xl bg-slate-50 text-4xl font-bold text-[#26744d]">
            {profileUrl
              ? <Image src={profileUrl} alt={client.full_name} width={160} height={160} unoptimized className="h-full w-full object-cover" />
              : client.full_name.charAt(0)}
          </div>
          {profileFileMissing && <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">The saved profile photo is missing from storage. Edit this profile and upload the photo again.</p>}
          <dl className="mt-6 space-y-4 text-sm">
            {field("Full Name", client.full_name)}
            {field("Client ID", client.id)}
            {field("Contact Number", client.contact_number)}
            {field("Gender", client.gender)}
            {field("Address", client.address)}
            {field("Registration Date", new Date(client.created_at).toLocaleDateString("en-PH", { timeZone: "Asia/Manila" }))}
          </dl>
        </section>

        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200/70 bg-white p-6">
            <h2 className="mb-5 text-lg font-bold">Forest Product Information</h2>
            <dl className="grid gap-4 sm:grid-cols-2">
              {field("Type of Forest Product", client.forest_product_type)}
              {field("Quantity and Unit", quantity == null ? null : `${Number(quantity).toLocaleString("en-PH")} ${unitLabel}`)}
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200/70 bg-white p-6">
            <h2 className="mb-5 text-lg font-bold">Transportation and Shipment Information</h2>
            <dl className="grid gap-4 sm:grid-cols-2">
              {field("Type of Vehicle", client.vehicle_type)}
              {field("Plate Number", client.plate_number)}
              {field("Place of Destination", client.destination)}
              {field("Consignee", client.consignee)}
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200/70 bg-white p-6">
            <h2 className="mb-5 text-lg font-bold">Approved By / Personnel Information</h2>
            <dl className="grid gap-4 sm:grid-cols-2">
              {field("Approved By", client.approved_by_name)}
              {field("Approving Account ID", client.registered_by)}
              {field("Last Modified By (account)", client.last_modified_by || client.registered_by)}
              {field("Last Updated", new Date(client.updated_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" }))}
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200/70 bg-white p-6">
            <h2 className="mb-5 text-lg font-bold">Uploaded Supporting Documents</h2>
            {documentLinks.length === 0
              ? <p className="grid h-32 place-items-center rounded-xl border border-dashed text-sm text-slate-500">No documents uploaded</p>
              : <div className="grid gap-4 sm:grid-cols-2">{documentLinks.map((document) => <FilePreview key={document.id} name={document.name} mimeType={document.mime_type} previewUrl={document.previewUrl} downloadUrl={document.downloadUrl} unavailable={document.unavailable} />)}</div>}
          </section>

          <ClientReportActions clientId={id} />

          <section className="rounded-2xl border border-slate-200/70 bg-white p-6">
            <h2 className="mb-5 text-lg font-bold">QR Code</h2>
            {token ? <QRManager clientId={id} token={token.token} name={client.full_name} initialActive={token.active} initialExpiresAt={token.expires_at} appUrl={getPublicAppUrl()} /> : <p className="text-sm text-slate-500">No QR code is assigned.</p>}
          </section>

          <section className="rounded-2xl border border-slate-200/70 bg-white p-6">
            <h2 className="mb-4 text-lg font-bold">Administrator Activity</h2>
            {activity?.length
              ? <ol className="space-y-3">{activity.map((entry) => <li key={entry.id} className="flex flex-col gap-1 border-l-2 border-emerald-200 pl-3 sm:flex-row sm:items-center sm:justify-between"><span className="text-sm font-semibold">{entry.action.replace(/_/g, " ")} · {entry.actor_name || entry.actor_id}</span><time className="text-xs text-slate-500">{new Date(entry.created_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</time></li>)}</ol>
              : <p className="text-sm text-slate-500">No activity recorded yet.</p>}
          </section>

          <section className="rounded-2xl border border-slate-200/70 bg-white p-6">
            <h2 className="mb-4 text-lg font-bold">Email Activity</h2>
            {emailActivity?.length
              ? <ol className="space-y-3">{emailActivity.map((entry) => <li key={entry.id} className="flex flex-col gap-1 border-l-2 border-emerald-200 pl-3 sm:flex-row sm:items-center sm:justify-between"><span className="min-w-0 break-words text-sm font-semibold">{entry.recipient_email} · {entry.status}</span><time className="shrink-0 text-xs text-slate-500">{new Date(entry.attempted_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</time></li>)}</ol>
              : <p className="text-sm text-slate-500">No email attempts recorded.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
