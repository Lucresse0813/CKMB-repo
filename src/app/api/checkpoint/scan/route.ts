import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { isAuthSessionStatus } from "@/lib/session-status";

const scanSchema = z.object({
  qrValue: z.string().max(4096),
  requestId: z.string().uuid(),
  checkpointId: z.string().uuid().nullable().optional(),
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON request is required." }, { status: 400 });
  }

  const parsed = scanSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid scan request." }, { status: 400 });
  }

  const supabase = await createServerSupabase();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Sign in is required to record a scan." }, { status: 401 });
  }

  const { data: sessionStatus, error: sessionError } = await supabase.rpc("get_auth_session_status");
  if (sessionError || !isAuthSessionStatus(sessionStatus)) {
    return NextResponse.json({ error: "Session status could not be verified." }, { status: 500 });
  }
  if (!sessionStatus.valid) {
    return NextResponse.json({ error: "Your session has expired or this account is inactive." }, { status: 401 });
  }
  if (sessionStatus.role !== "admin" && sessionStatus.role !== "checkpoint") {
    return NextResponse.json({ error: "Checkpoint access is required." }, { status: 403 });
  }

  const { data, error } = await supabase.rpc("record_checkpoint_qr_scan", {
    p_qr_value: parsed.data.qrValue,
    p_request_id: parsed.data.requestId,
    p_checkpoint_id: parsed.data.checkpointId ?? null,
  });
  if (error) {
    const isPermissionError = error.code === "42501";
    return NextResponse.json(
      { error: error.message },
      { status: isPermissionError ? 403 : 400 },
    );
  }
  if (!data) {
    return NextResponse.json({ error: "The scan result was not returned by the database." }, { status: 502 });
  }

  if (!isRecord(data)) {
    return NextResponse.json({ error: "The scan result has an invalid format." }, { status: 502 });
  }

  const responseBody: Record<string, unknown> = { ...data };
  if (data.status === "successful" || data.status === "already_recorded") {
    const { data: publicClient, error: publicClientError } = await supabase.rpc(
      "get_public_client",
      { p_token: parsed.data.qrValue },
    );

    if (publicClientError) {
      console.error("Could not load QR-shared client information after checkpoint scan:", publicClientError.message);
      responseBody.client_details_error = "The scan was recorded, but shared client information could not be loaded.";
    } else if (!isRecord(publicClient) || typeof publicClient.full_name !== "string") {
      responseBody.client_details_error = "The scan was recorded, but no shared client information is available.";
    } else {
      const quantity = publicClient.quantity ?? publicClient.total_board_feet;
      const profileImageAvailable =
        typeof publicClient.profile_url === "string" && publicClient.profile_url.length > 0;

      responseBody.client_details = {
        full_name: publicClient.full_name,
        profile_image_url: profileImageAvailable
          ? `/api/qr/${encodeURIComponent(parsed.data.qrValue)}/files/profile`
          : null,
        contact_number: nullableString(publicClient.contact_number),
        gender: nullableString(publicClient.gender),
        address: nullableString(publicClient.address),
        forest_product_type: nullableString(publicClient.forest_product_type),
        quantity:
          typeof quantity === "number" || typeof quantity === "string"
            ? quantity
            : null,
        measurement_unit: nullableString(publicClient.measurement_unit) || "BF",
        approved_by_name: nullableString(publicClient.approved_by_name),
      };
    }
  }

  return NextResponse.json(responseBody);
}
