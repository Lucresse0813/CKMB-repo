import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { QRManager } from "@/components/qr-manager";
import { Pencil, FileText, Download } from "lucide-react";

export default async function ClientDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: client } = await supabase.from("clients").select("*").eq("id", id).eq("owner_id", user!.id).single();
  if (!client) return <div className="rounded-2xl border bg-white p-8 text-center">Client not found.</div>;
  const { data: token } = await supabase.from("qr_tokens").select("token, active").eq("client_id", id).single();
  const { data: documents } = await supabase.from("client_documents").select("*").eq("client_id", id).order("created_at", { ascending: false });

  let profileUrl = "";
  if (client.profile_url) {
    const { data } = await supabase.storage.from("client-files").createSignedUrl(client.profile_url, 3600);
    profileUrl = data?.signedUrl || "";
  }
  const documentLinks = await Promise.all((documents || []).map(async (document) => {
    const { data } = await supabase.storage.from("client-files").createSignedUrl(document.file_path, 3600);
    return { ...document, url: data?.signedUrl || "" };
  }));

  return (
    <div>
      <div className="mb-7 flex items-center justify-between"><div><p className="text-sm font-semibold text-[#26744d]">Client Profile</p><h1 className="mt-1 text-3xl font-bold">{client.full_name}</h1></div><Link href={`/dashboard/clients/${id}/edit`} className="flex h-11 items-center rounded-xl border px-4 text-sm font-bold"><Pencil size={17} className="mr-2" />Edit Profile</Link></div>
      <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
        <section className="rounded-2xl border border-slate-200/70 bg-white p-6">
          <div className="mx-auto grid h-40 w-40 place-items-center overflow-hidden rounded-full bg-emerald-100 text-4xl font-bold text-[#26744d]">{profileUrl ? <img src={profileUrl} alt={client.full_name} className="h-full w-full object-cover" /> : client.full_name.charAt(0)}</div>
          <dl className="mt-6 space-y-4 text-sm"><div><dt className="text-xs font-semibold uppercase text-slate-400">Full Name</dt><dd className="mt-1 font-semibold">{client.full_name}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Contact Number</dt><dd className="mt-1 font-semibold">{client.contact_number}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Gender</dt><dd className="mt-1 font-semibold">{client.gender}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Address</dt><dd className="mt-1 font-semibold">{client.address}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Registration Date</dt><dd className="mt-1 font-semibold">{new Date(client.created_at).toLocaleDateString()}</dd></div></dl>
        </section>
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200/70 bg-white p-6"><h2 className="mb-5 text-lg font-bold">Uploaded Documents</h2>{documentLinks.length === 0 ? <p className="grid h-32 place-items-center rounded-xl border border-dashed text-sm text-slate-500">No documents uploaded</p> : <div className="grid gap-3 sm:grid-cols-2">{documentLinks.map((document) => <div key={document.id} className="flex items-center rounded-xl border p-4"><FileText size={20} className="mr-3 text-[#26744d]" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{document.name}</p><p className="mt-1 text-xs text-slate-400">{document.mime_type || "Document"}</p></div>{document.url && <a href={document.url} target="_blank" className="rounded-lg p-2 hover:bg-slate-100"><Download size={17} /></a>}</div>)}</div>}</section>
          <section className="rounded-2xl border border-slate-200/70 bg-white p-6"><h2 className="mb-5 text-lg font-bold">QR Code</h2>{token ? <QRManager clientId={id} token={token.token} name={client.full_name} /> : <p className="text-sm text-slate-500">No QR code is assigned.</p>}</section>
        </div>
      </div>
    </div>
  );
}
