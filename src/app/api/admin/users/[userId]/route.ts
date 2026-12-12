import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/server/require-admin";
import { createAdminSupabase } from "@/lib/supabase/admin";

const updateSchema = z.object({
  role: z.enum(["admin", "checkpoint", "pending"]),
  checkpointId: z.string().uuid().nullable().optional(),
  isActive: z.boolean(),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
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

  const { role, checkpointId, isActive, fullName, email } = parsed.data;
  if (role === "checkpoint" && !checkpointId) {
    return NextResponse.json({ error: "Choose a checkpoint for checkpoint personnel." }, { status: 400 });
  }

  try {
    const admin = createAdminSupabase();
    const { data: currentProfile, error: currentProfileError } = await admin
      .from("profiles")
      .select("role, full_name")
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

    const { data: authUser, error: authUserError } = await admin.auth.admin.getUserById(userId);
    if (authUserError) throw authUserError;
    if (!authUser.user) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const previousEmail = authUser.user.email || "";
    const previousMetadata = authUser.user.user_metadata || {};
    const emailChanged = email !== previousEmail.toLowerCase();
    const nameChanged = fullName !== currentProfile.full_name;
    if (emailChanged || nameChanged) {
      const { error: authUpdateError } = await admin.auth.admin.updateUserById(userId, {
        ...(emailChanged ? { email, email_confirm: true } : {}),
        ...(nameChanged ? { user_metadata: { ...previousMetadata, full_name: fullName } } : {}),
      });
      if (authUpdateError) {
        return NextResponse.json(
          { error: authUpdateError.message.toLowerCase().includes("already") ? "An account with this email already exists." : "The account details could not be updated." },
          { status: 400 },
        );
      }
    }

    const { data, error } = await admin
      .from("profiles")
      .update({
        full_name: fullName,
        role,
        is_active: isActive,
        checkpoint_id: role === "checkpoint" ? checkpointId : null,
      })
      .eq("id", userId)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      if (emailChanged || nameChanged) {
        const { error: rollbackError } = await admin.auth.admin.updateUserById(userId, {
          ...(emailChanged ? { email: previousEmail, email_confirm: true } : {}),
          ...(nameChanged ? { user_metadata: previousMetadata } : {}),
        });
        if (rollbackError) console.error("Could not roll back account details after profile update failed:", rollbackError);
      }
      if (error) throw error;
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    return NextResponse.json({ updated: true });
  } catch (error) {
    console.error("Could not update account role:", error);
    const message = error instanceof Error ? error.message : "The account role could not be updated.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
