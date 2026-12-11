import { createServerSupabase } from "@/lib/supabase/server";
import { QRTable } from "@/components/qr-table";
import { getPublicAppUrl } from "@/lib/public-app-url";

export default async function QRPage() {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: clients, error: clientsError } = await supabase
    .from("clients")
    .select("id, full_name, created_at")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });
  if (clientsError) throw clientsError;

  const clientIds = (clients || []).map((client) => client.id);
  const { data: tokens, error: tokenError } = clientIds.length
    ? await supabase
        .from("qr_tokens")
        .select("client_id, token, active, expires_at")
        .in("client_id", clientIds)
    : { data: [], error: null };
  if (tokenError) throw tokenError;

  const appUrl = getPublicAppUrl() || "";
  const tokenByClient = new Map((tokens || []).map((token) => [token.client_id, token]));
  const rows = (clients || []).map((client) => {
    const token = tokenByClient.get(client.id);
    return {
      id: client.id,
      name: client.full_name,
      token: token?.token || null,
      active: Boolean(token?.active),
      expiresAt: token?.expires_at || null,
    };
  });

  return (
    <div>
      <div className="mb-7">
        <p className="text-sm font-semibold text-[#26744d]">Secure Links</p>
        <h1 className="mt-1 text-3xl font-bold">QR Codes</h1>
      </div>
      <QRTable rows={rows} appUrl={appUrl} />
    </div>
  );
}
