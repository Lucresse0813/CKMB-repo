import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { FileText, Download, ShieldCheck } from "lucide-react";

export const instant = false;

export default async function PublicQRPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#edf3ef] p-6">
        <div className="max-w-md rounded-3xl bg-white p-8 text-center shadow-xl">
          <h1 className="text-2xl font-bold">Application Configuration Required</h1>
          <p className="mt-3 text-sm leading-6 text-slate-500">Configure the Supabase environment variables before public QR records can be viewed.</p>
        </div>
      </main>
    );
  }
  const supabase = await createServerSupabase();
  const { data: client, error } = await supabase.rpc("get_public_client", { p_token: token });
  if (error || !client) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#edf3ef] p-6">
        <div className="max-w-md rounded-3xl bg-white p-8 text-center shadow-xl">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-red-50 text-red-600">!</div>
          <h1 className="mt-5 text-2xl font-bold">QR Code Unavailable</h1>
          <p className="mt-3 text-sm leading-6 text-slate-500">This QR code is invalid or has been revoked. Please contact the issuing office for assistance.</p>
        </div>
      </main>
    );
  }

  const admin = process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL
    ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
    : null;
  let profileUrl = "";
  if (admin && client.profile_url) {
    const { data } = await admin.storage.from("client-files").createSignedUrl(client.profile_url, 3600);
    profileUrl = data?.signedUrl || "";
  }
  const docs = await Promise.all(((client.documents || []) as Array<{ id: string; name: string; file_path: string; mime_type: string }>).map(async (doc) => {
    if (!admin) return { ...doc, url: "" };
    const { data } = await admin.storage.from("client-files").createSignedUrl(doc.file_path, 3600);
    return { ...doc, url: data?.signedUrl || "" };
  }));

  return (
    <main className="min-h-screen bg-[#edf3ef] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-[28px] border border-white bg-white shadow-[0_20px_60px_rgba(27,79,57,.12)]">
        <header className="bg-[#174d35] px-6 py-5 text-white"><div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-[10px] font-bold">DENR</div><div><p className="font-bold">CENRO Kiamba</p><p className="text-xs text-emerald-100/70">Authorized Client Record</p></div></div></header>
        <section className="p-6 sm:p-8">
          <div className="flex items-center gap-5"><div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-full bg-emerald-100 text-3xl font-bold text-[#26744d]">{profileUrl ? <img src={profileUrl} alt={client.full_name} className="h-full w-full object-cover" /> : client.full_name?.charAt(0)}</div><div><p className="text-xs font-bold uppercase tracking-wider text-[#26744d]">Client Profile</p><h1 className="mt-2 text-2xl font-bold">{client.full_name}</h1></div></div>
          <dl className="mt-7 grid gap-3 rounded-2xl bg-slate-50 p-5 sm:grid-cols-2">{client.contact_number && <div><dt className="text-xs font-semibold uppercase text-slate-400">Contact Number</dt><dd className="mt-1 font-semibold">{client.contact_number}</dd></div>} {client.gender && <div><dt className="text-xs font-semibold uppercase text-slate-400">Gender</dt><dd className="mt-1 font-semibold">{client.gender}</dd></div>} {client.address && <div className="sm:col-span-2"><dt className="text-xs font-semibold uppercase text-slate-400">Complete Address</dt><dd className="mt-1 font-semibold">{client.address}</dd></div>}</dl>
          {docs.length > 0 && <section className="mt-7"><h2 className="mb-4 text-lg font-bold">Shared Documents</h2><div className="space-y-3">{docs.map((doc) => <div key={doc.id} className="flex items-center rounded-xl border p-4"><FileText size={20} className="mr-3 text-[#26744d]" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{doc.name}</p><p className="mt-1 text-xs text-slate-400">{doc.mime_type || "Document"}</p></div>{doc.url && <a href={doc.url} target="_blank" className="rounded-lg p-2 hover:bg-slate-100"><Download size={17} /></a>}</div>)}</div></section>}
          <div className="mt-8 flex items-center justify-center gap-2 border-t pt-5 text-xs text-slate-400"><ShieldCheck size={15} />Information shown only with administrator approval</div>
        </section>
      </div>
    </main>
  );
}
