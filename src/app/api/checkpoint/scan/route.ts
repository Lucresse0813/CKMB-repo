import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";
import { isAuthSessionStatus } from "@/lib/session-status";

const scanSchema = z.object({
  qrValue: z.string().max(4096),
  requestId: z.string().uuid(),
  checkpointId: z.string().uuid().nullable().optional(),
});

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

  return NextResponse.json(data);
}
