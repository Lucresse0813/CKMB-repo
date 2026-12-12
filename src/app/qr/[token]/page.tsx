import { connection } from "next/server";
import { ShieldCheck } from "lucide-react";
import { FilePreview } from "@/components/file-preview";
import Image from "next/image";
import { createPublicSupabase } from "@/lib/supabase/public";

export const instant = false;

export default async function PublicQRPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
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
  const supabase = createPublicSupabase();
  const { data: client, error } = await supabase.rpc("get_public_client", { p_token: token });
  if (error) {
    console.error("Public QR lookup failed:", error.message);
  }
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

  const profileUrl = client.profile_url
    ? `/api/qr/${encodeURIComponent(token)}/files/profile`
    : "";
  const docs = (client.documents || []) as Array<{
    id: string;
    name: string;
    mime_type: string | null;
  }>;

  return (
    <main className="min-h-screen bg-[#edf3ef] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-[28px] border border-white bg-white shadow-[0_20px_60px_rgba(27,79,57,.12)]">
        <header className="bg-[#174d35] px-6 py-5 text-white"><div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-[10px] font-bold">DENR</div><div><p className="font-bold">CENRO Kiamba</p><p className="text-xs text-emerald-100/70">Authorized Client Record</p></div></div></header>
        <section className="p-6 sm:p-8">
          <div className="flex items-center gap-5"><div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-slate-50 text-3xl font-bold text-[#26744d]">{profileUrl ? <Image src={profileUrl} alt={client.full_name} width={96} height={96} unoptimized className="h-full w-full object-contain" /> : client.full_name?.charAt(0)}</div><div><p className="text-xs font-bold uppercase tracking-wider text-[#26744d]">Client Profile</p><h1 className="mt-2 text-2xl font-bold">{client.full_name}</h1></div></div>
          <dl className="mt-7 grid gap-3 rounded-2xl bg-slate-50 p-5 sm:grid-cols-2">{client.contact_number && <div><dt className="text-xs font-semibold uppercase text-slate-400">Contact Number</dt><dd className="mt-1 font-semibold">{client.contact_number}</dd></div>} {client.gender && <div><dt className="text-xs font-semibold uppercase text-slate-400">Gender</dt><dd className="mt-1 font-semibold">{client.gender}</dd></div>} {client.address && <div className="sm:col-span-2"><dt className="text-xs font-semibold uppercase text-slate-400">Complete Address</dt><dd className="mt-1 font-semibold">{client.address}</dd></div>}<div><dt className="text-xs font-semibold uppercase text-slate-400">Type of Forest Product</dt><dd className="mt-1 font-semibold">{client.forest_product_type || "Not recorded"}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-400">Quantity</dt><dd className="mt-1 font-semibold">{(client.quantity ?? client.total_board_feet) == null ? "Not recorded" : `${Number(client.quantity ?? client.total_board_feet).toLocaleString()} ${client.measurement_unit === "M3" ? "Cubic Meter (m³)" : "Board Feet (BF)"}`}</dd></div><div className="sm:col-span-2"><dt className="text-xs font-semibold uppercase text-slate-400">Approved By</dt><dd className="mt-1 font-semibold">{client.approved_by_name || "Not recorded"}</dd></div></dl>
          {docs.length > 0 && <section className="mt-7"><h2 className="mb-4 text-lg font-bold">Shared Documents</h2><div className="space-y-4">{docs.map((doc) => { const baseUrl = `/api/qr/${encodeURIComponent(token)}/files/${encodeURIComponent(doc.id)}`; return <FilePreview key={doc.id} name={doc.name} mimeType={doc.mime_type} previewUrl={baseUrl} downloadUrl={`${baseUrl}?download=1`} />; })}</div></section>}
          <div className="mt-8 flex items-center justify-center gap-2 border-t pt-5 text-xs text-slate-400"><ShieldCheck size={15} />Information shown only with administrator approval</div>
        </section>
      </div>
    </main>
  );
}
