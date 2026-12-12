import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/server/require-admin";
import { createAdminSupabase } from "@/lib/supabase/admin";

const updateSchema = z.object({
  role: z.enum(["admin", "checkpoint", "pending"]),
  checkpointId: z.string().uuid().nullable().optional(),
  isActive: z.boolean(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  }
  const { userId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    return NextResponse.json({ error: "Invalid account identifier." }, { status: 400 });
  }
  if (userId === authorization.user.id) {
    return NextResponse.json({ error: "You cannot change or deactivate your own account." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON request is required." }, { status: 400 });
  }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid role assignment." }, { status: 400 });
  }

  const { role, checkpointId, isActive } = parsed.data;
  if (role === "checkpoint" && !checkpointId) {
    return NextResponse.json({ error: "Choose a checkpoint for checkpoint personnel." }, { status: 400 });
  }

  try {
    const admin = createAdminSupabase();
    const { data: currentProfile, error: currentProfileError } = await admin
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();
    if (currentProfileError) throw currentProfileError;
    if (!currentProfile) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    if (role === "pending" && currentProfile.role !== "pending") {
      return NextResponse.json({ error: "An assigned account cannot be changed to unassigned." }, { status: 400 });
    }

    if (role === "checkpoint") {
      const { data: checkpoint, error: checkpointError } = await admin
        .from("checkpoints")
        .select("id")
        .eq("id", checkpointId!)
        .eq("active", true)
        .maybeSingle();
      if (checkpointError) throw checkpointError;
      if (!checkpoint) {
        return NextResponse.json({ error: "The selected checkpoint is unavailable." }, { status: 400 });
      }
    }

    const { data, error } = await admin
      .from("profiles")
      .update({
        role,
        is_active: isActive,
        checkpoint_id: role === "checkpoint" ? checkpointId : null,
      })
      .eq("id", userId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    return NextResponse.json({ updated: true });
  } catch (error) {
    console.error("Could not update account role:", error);
    const message = error instanceof Error ? error.message : "The account role could not be updated.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
