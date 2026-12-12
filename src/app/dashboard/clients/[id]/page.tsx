import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { QRManager } from "@/components/qr-manager";
import { Pencil } from "lucide-react";
import { FilePreview } from "@/components/file-preview";
import Image from "next/image";
import { getPublicAppUrl } from "@/lib/public-app-url";
import { isMissingStorageObject } from "@/lib/storage-errors";

export default async function ClientDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: client, error: clientError } = await supabase.from("clients").select("*").eq("id", id).single();
  if (clientError && clientError.code !== "PGRST116") throw clientError;
  if (!client) return <div className="rounded-2xl border bg-white p-8 text-center">Client not found.</div>;
  const [{ data: token, error: tokenError }, { data: documents, error: documentsError }, { data: activity, error: activityError }] = await Promise.all([
    supabase.from("qr_tokens").select("token, active, expires_at").eq("client_id", id).maybeSingle(),
    supabase.from("client_documents").select("*").eq("client_id", id).order("created_at", { ascending: false }),
    supabase.from("client_activity_log").select("id, actor_id, actor_name, action, created_at").eq("client_id", id).order("created_at", { ascending: false }).limit(10),
  ]);
  if (tokenError) throw tokenError;
  if (documentsError) throw documentsError;
  if (activityError) throw activityError;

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

  return (
    <div>
      <div className="mb-7 flex items-center justify-between"><div><p className="text-sm font-semibold text-[#26744d]">Client Profile</p><h1 className="mt-1 text-3xl font-bold">{client.full_name}</h1></div><Link href={`/dashboard/clients/${id}/edit`} className="flex h-11 items-center rounded-xl border px-4 text-sm font-bold"><Pencil size={17} className="mr-2" />Edit Profile</Link></div>
      <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
        <section className="rounded-2xl border border-slate-200/70 bg-white p-6">
          <div className="mx-auto grid h-40 w-40 place-items-center overflow-hidden rounded-2xl bg-slate-50 text-4xl font-bold text-[#26744d]">{profileUrl ? <Image src={profileUrl} alt={client.full_name} width={160} height={160} unoptimized className="h-full w-full object-contain" /> : client.full_name.charAt(0)}</div>
          {profileFileMissing && <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">The saved profile photo is missing from storage. Edit this profile and upload the photo again.</p>}
          <dl className="mt-6 space-y-4 text-sm"><div><dt className="text-xs font-semibold uppercase text-slate-400">Full Name</dt><dd className="mt-1 font-semibold">{client.full_name}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Contact Number</dt><dd className="mt-1 font-semibold">{client.contact_number}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Gender</dt><dd className="mt-1 font-semibold">{client.gender}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Address</dt><dd className="mt-1 font-semibold">{client.address}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Type of Forest Product</dt><dd className="mt-1 font-semibold">{client.forest_product_type || "Not recorded"}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Total Board Feet</dt><dd className="mt-1 font-semibold">{client.total_board_feet == null ? "Not recorded" : `${Number(client.total_board_feet).toLocaleString()} board ft`}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Approved By</dt><dd className="mt-1 font-semibold">{client.approved_by_name}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Created By (account)</dt><dd className="mt-1 break-all font-semibold">{client.registered_by}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Last Modified By (account)</dt><dd className="mt-1 break-all font-semibold">{client.last_modified_by || client.registered_by}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Last Updated</dt><dd className="mt-1 font-semibold">{new Date(client.updated_at).toLocaleString()}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Registration Date</dt><dd className="mt-1 font-semibold">{new Date(client.created_at).toLocaleDateString()}</dd></div></dl>
        </section>
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200/70 bg-white p-6"><h2 className="mb-5 text-lg font-bold">Uploaded Documents</h2>{documentLinks.length === 0 ? <p className="grid h-32 place-items-center rounded-xl border border-dashed text-sm text-slate-500">No documents uploaded</p> : <div className="grid gap-4 sm:grid-cols-2">{documentLinks.map((document) => <FilePreview key={document.id} name={document.name} mimeType={document.mime_type} previewUrl={document.previewUrl} downloadUrl={document.downloadUrl} unavailable={document.unavailable} />)}</div>}</section>
          <section className="rounded-2xl border border-slate-200/70 bg-white p-6"><h2 className="mb-5 text-lg font-bold">QR Code</h2>{token ? <QRManager clientId={id} token={token.token} name={client.full_name} initialActive={token.active} initialExpiresAt={token.expires_at} appUrl={getPublicAppUrl()} /> : <p className="text-sm text-slate-500">No QR code is assigned.</p>}</section>
          <section className="rounded-2xl border border-slate-200/70 bg-white p-6"><h2 className="mb-4 text-lg font-bold">Administrator Activity</h2>{activity?.length ? <ol className="space-y-3">{activity.map((entry) => <li key={entry.id} className="flex flex-col gap-1 border-l-2 border-emerald-200 pl-3 sm:flex-row sm:items-center sm:justify-between"><span className="text-sm font-semibold">{entry.action.replace(/_/g, " ")} · {entry.actor_name || entry.actor_id}</span><time className="text-xs text-slate-500">{new Date(entry.created_at).toLocaleString()}</time></li>)}</ol> : <p className="text-sm text-slate-500">No activity recorded yet.</p>}</section>
        </div>
      </div>
    </div>
  );
}
