import { createServerSupabase } from "@/lib/supabase/server";
import { ClientForm } from "@/components/client-form";

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: client, error: clientError } = await supabase.from("clients").select("*").eq("id", id).single();
  if (clientError && clientError.code !== "PGRST116") throw clientError;
  if (!client) return <div className="rounded-2xl border bg-white p-8 text-center">Client not found.</div>;
  const profilePreviewUrl = client.profile_url
    ? await supabase.storage.from("client-files").createSignedUrl(client.profile_url, 3600)
    : null;
  if (profilePreviewUrl?.error) throw profilePreviewUrl.error;
  return <div><div className="mb-7"><p className="text-sm font-semibold text-[#26744d]">Client Profiles</p><h1 className="mt-1 text-3xl font-bold">Edit Client</h1></div><ClientForm initial={{ ...client, profile_preview_url: profilePreviewUrl?.data.signedUrl }} /></div>;
}
