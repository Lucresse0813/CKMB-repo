import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/server/require-admin";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { getPublicAppUrl } from "@/lib/public-app-url";

const inviteSchema = z.object({
  email: z.string().email().max(254),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(["admin", "checkpoint"]),
  checkpointId: z.string().uuid().nullable().optional(),
});

async function listAllAuthUsers(admin: ReturnType<typeof createAdminSupabase>) {
  const users: { id: string; email?: string }[] = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < 1000) return users;
  }
}

export async function GET() {
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  }

  try {
    const admin = createAdminSupabase();
    const [{ data: profiles, error: profilesError }, { data: checkpoints, error: checkpointsError }, authUsers] =
      await Promise.all([
        admin.from("profiles").select("id, full_name, role, is_active, checkpoint_id, created_at").order("full_name"),
        admin.from("checkpoints").select("id, name, active").order("name"),
        listAllAuthUsers(admin),
      ]);
    if (profilesError) throw profilesError;
    if (checkpointsError) throw checkpointsError;

    const emailById = new Map(authUsers.map((user) => [user.id, user.email || ""]));
    const checkpointById = new Map((checkpoints || []).map((checkpoint) => [checkpoint.id, checkpoint.name]));
    const users = (profiles || []).map((profile) => ({
      ...profile,
      email: emailById.get(profile.id) || "",
      checkpointName: profile.checkpoint_id ? checkpointById.get(profile.checkpoint_id) || "Inactive checkpoint" : null,
    }));

    return NextResponse.json({ users, checkpoints, currentUserId: authorization.user.id });
  } catch (error) {
    console.error("Could not load administrator accounts:", error);
    return NextResponse.json({ error: "Account management is unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON request is required." }, { status: 400 });
  }
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid invitation details." }, { status: 400 });
  }

  const { email, fullName, role, checkpointId } = parsed.data;
  if (role === "checkpoint" && !checkpointId) {
    return NextResponse.json({ error: "Choose a checkpoint for checkpoint personnel." }, { status: 400 });
  }

  try {
    const admin = createAdminSupabase();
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

    const appUrl = getPublicAppUrl() || new URL(request.url).origin;
    const inviteRedirect = new URL("/auth/callback", appUrl);
    inviteRedirect.searchParams.set("next", "/reset-password");
    const { data, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName },
      redirectTo: inviteRedirect.toString(),
    });
    if (inviteError) {
      return NextResponse.json({ error: inviteError.message }, { status: 400 });
    }
    if (!data.user) {
      return NextResponse.json({ error: "The invitation did not create an account." }, { status: 502 });
    }

    const { error: profileError } = await admin.from("profiles").upsert(
      {
        id: data.user.id,
        full_name: fullName,
        role,
        checkpoint_id: role === "checkpoint" ? checkpointId : null,
      },
      { onConflict: "id" },
    );
    if (profileError) {
      const { error: rollbackError } = await admin.auth.admin.deleteUser(data.user.id);
      if (rollbackError) console.error("Could not remove incomplete invited account:", rollbackError);
      throw profileError;
    }

    return NextResponse.json({ invited: true }, { status: 201 });
  } catch (error) {
    console.error("Could not invite administrator account:", error);
    return NextResponse.json({ error: "The invitation could not be completed." }, { status: 503 });
  }
}
