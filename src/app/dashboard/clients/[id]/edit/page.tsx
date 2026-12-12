import { createServerSupabase } from "@/lib/supabase/server";
import { ClientForm } from "@/components/client-form";
import { isMissingStorageObject } from "@/lib/storage-errors";

export default async function EditClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: client, error: clientError } = await supabase.from("clients").select("*").eq("id", id).single();
  if (clientError && clientError.code !== "PGRST116") throw clientError;
  if (!client) return <div className="rounded-2xl border bg-white p-8 text-center">Client not found.</div>;
  let profilePreviewUrl: string | undefined;
  let profileFileMissing = false;
  if (client.profile_url) {
    const { data, error } = await supabase.storage.from("client-files").createSignedUrl(client.profile_url, 3600);
    if (error) {
      if (!isMissingStorageObject(error)) throw error;
      profileFileMissing = true;
    } else {
      profilePreviewUrl = data.signedUrl;
    }
  }
  return <div><div className="mb-7"><p className="text-sm font-semibold text-[#26744d]">Client Profiles</p><h1 className="mt-1 text-3xl font-bold">Edit Client</h1></div>{profileFileMissing && <p role="status" className="mb-5 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">The saved profile photo is missing from storage. Choose or take a replacement photo before saving if you want to restore it.</p>}<ClientForm initial={{ ...client, profile_preview_url: profilePreviewUrl }} /></div>;
}
