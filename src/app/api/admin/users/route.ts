import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { requireAdmin } from "@/lib/server/require-admin";
import { createAdminSupabase } from "@/lib/supabase/admin";

const createUserSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  fullName: z.string().trim().min(2).max(120),
  password: z.string().min(8).max(72),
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

async function removeCreationPermit(admin: ReturnType<typeof createAdminSupabase>, permitToken: string) {
  const { error } = await admin
    .from("admin_account_creation_permits")
    .delete()
    .eq("permit_token", permitToken);
  if (error) console.error("Could not remove temporary administrator account permit:", error);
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
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid account details." }, { status: 400 });
  }

  const { email, fullName, password, role, checkpointId } = parsed.data;
  if (role === "checkpoint" && !checkpointId) {
    return NextResponse.json({ error: "Choose a checkpoint for checkpoint personnel." }, { status: 400 });
  }

  let createdUserId: string | null = null;
  let createdPermitToken: string | null = null;
  let adminClient: ReturnType<typeof createAdminSupabase> | null = null;
  try {
    const admin = createAdminSupabase();
    adminClient = admin;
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

    const { error: expiredPermitsError } = await admin
      .from("admin_account_creation_permits")
      .delete()
      .lt("expires_at", new Date().toISOString());
    if (expiredPermitsError) {
      console.error("Could not clear expired administrator account permits:", expiredPermitsError);
      return NextResponse.json(
        { error: "Account creation is not configured. Apply the updated admin password account-creation migration in Supabase." },
        { status: 503 },
      );
    }

    const permitToken = randomBytes(32).toString("hex");
    const { error: permitError } = await admin.from("admin_account_creation_permits").insert({
      permit_token: permitToken,
      email,
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });
    if (permitError) {
      console.error("Could not authorize administrator account creation:", permitError);
      return NextResponse.json(
        { error: "Account creation is not configured. Apply the updated admin password account-creation migration in Supabase." },
        { status: 503 },
      );
    }
    createdPermitToken = permitToken;

    const { data, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        admin_account_creation_permit: permitToken,
      },
    });
    if (createError) {
      await removeCreationPermit(admin, permitToken);
      createdPermitToken = null;
      const message = createError.message.toLowerCase().includes("already")
        ? "An account with this email already exists."
        : createError.message === "Database error creating new user"
          ? "Supabase blocked account creation. Run the updated admin password account-creation migration in this project, then retry."
          : createError.message;
      console.error("Supabase rejected administrator account creation:", {
        code: createError.code,
        message: createError.message,
      });
      return NextResponse.json(
        { error: createError.code === "email_exists" ? "An account with this email already exists." : message },
        {
          status: typeof createError.status === "number" && createError.status >= 400 && createError.status < 500
            ? createError.status
            : 400,
        },
      );
    }
    if (!data.user) {
      await removeCreationPermit(admin, permitToken);
      createdPermitToken = null;
      return NextResponse.json({ error: "Supabase did not return the created account." }, { status: 502 });
    }
    createdUserId = data.user.id;
    createdPermitToken = null;

    const { error: metadataError } = await admin.auth.admin.updateUserById(data.user.id, {
      user_metadata: { full_name: fullName },
    });
    if (metadataError) throw metadataError;

    const { error: profileError } = await admin.from("profiles").upsert(
      {
        id: data.user.id,
        full_name: fullName,
        role,
        checkpoint_id: role === "checkpoint" ? checkpointId : null,
      },
      { onConflict: "id" },
    );
    if (profileError) throw profileError;

    createdUserId = null;
    return NextResponse.json({ created: true }, { status: 201 });
  } catch (error) {
    if (createdPermitToken && adminClient) {
      await removeCreationPermit(adminClient, createdPermitToken);
    }
    if (createdUserId && adminClient) {
      const { error: rollbackError } = await adminClient.auth.admin.deleteUser(createdUserId);
      if (rollbackError) console.error("Could not remove incomplete account:", rollbackError);
    }
    console.error("Could not create administrator account:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "The account could not be created." },
      { status: 503 },
    );
  }
}
