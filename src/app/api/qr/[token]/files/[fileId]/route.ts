import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { createPublicSupabase } from "@/lib/supabase/public";

type PublicDocument = {
  id: string;
  name: string;
  file_path: string;
  mime_type: string | null;
};

type PublicClient = {
  full_name: string;
  profile_url: string | null;
  documents: PublicDocument[];
};

const allowedTypes = new Set(["image/jpeg", "image/png", "application/pdf"]);

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string; fileId: string }> },
) {
  const { token, fileId } = await params;
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return NextResponse.json({ error: "File service is not configured." }, { status: 503 });
  }
  const publicSupabase = createPublicSupabase();
  const { data: client, error: clientError } = await publicSupabase.rpc(
    "get_public_client",
    { p_token: token },
  );

  if (clientError) {
    console.error("Public QR file lookup failed:", clientError.message);
    return NextResponse.json({ error: "File lookup failed." }, { status: 502 });
  }
  if (!client) {
    return NextResponse.json({ error: "File unavailable." }, { status: 404 });
  }

  const publicClient = client as PublicClient;
  let filePath: string | null = null;
  let fileName: string;
  let expectedType: string | null = null;

  if (fileId === "profile") {
    filePath = publicClient.profile_url;
    fileName = `${publicClient.full_name}-profile`;
  } else {
    const document = publicClient.documents?.find((item) => item.id === fileId);
    if (!document) {
      return NextResponse.json({ error: "File unavailable." }, { status: 404 });
    }
    filePath = document.file_path;
    fileName = document.name;
    expectedType = document.mime_type;
  }

  if (!filePath) {
    return NextResponse.json({ error: "File unavailable." }, { status: 404 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    return NextResponse.json({ error: "File service is not configured." }, { status: 503 });
  }

  const admin = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: file, error: downloadError } = await admin.storage
    .from("client-files")
    .download(filePath);

  if (downloadError || !file) {
    return NextResponse.json({ error: "File could not be loaded." }, { status: 502 });
  }

  const mimeType = file.type || expectedType || "application/octet-stream";
  if (!allowedTypes.has(mimeType)) {
    return NextResponse.json({ error: "File type is not supported." }, { status: 415 });
  }
  if (fileId === "profile" && !mimeType.startsWith("image/")) {
    return NextResponse.json({ error: "Profile image is unavailable." }, { status: 415 });
  }

  const encodedName = encodeURIComponent(fileName).replace(/['()*]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  const disposition = request.nextUrl.searchParams.has("download")
    ? "attachment"
    : "inline";

  return new Response(file, {
    headers: {
      "Content-Type": mimeType,
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodedName}`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
