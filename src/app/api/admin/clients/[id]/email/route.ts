import { NextResponse } from "next/server";
import { z } from "zod";
import { ClientReportError, generateClientInformationPdf } from "@/lib/client-report";
import { GmailApiError, sendClientReportEmail } from "@/lib/gmail-api";
import { requireAdmin } from "@/lib/server/require-admin";
import { createAdminSupabase } from "@/lib/supabase/admin";

const clientIdSchema = z.string().uuid();
const emailSchema = z.object({
  recipient: z.string().trim().email().max(254),
  subject: z.string().trim().min(3).max(200).refine((value) => !/[\r\n]/.test(value), "Subject must be one line."),
  message: z.string().trim().min(10).max(5000),
});
const MAX_EMAIL_PDF_BYTES = 17 * 1024 * 1024;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const authorization = await requireAdmin();
  if (!authorization.ok) {
    return NextResponse.json({ error: authorization.message }, { status: authorization.status });
  }

  const { id } = await params;
  const parsedId = clientIdSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "A valid client ID is required." }, { status: 400 });
  }

  let requestBody: unknown;
  try {
    requestBody = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid JSON request is required." }, { status: 400 });
  }
  const parsedBody = emailSchema.safeParse(requestBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: parsedBody.error.issues[0]?.message || "Enter a valid recipient, subject, and message." },
      { status: 400 },
    );
  }

  try {
    const report = await generateClientInformationPdf(authorization.supabase, parsedId.data);
    if (report.bytes.byteLength > MAX_EMAIL_PDF_BYTES) {
      return NextResponse.json(
        { error: "The generated PDF is too large to send through Gmail. Reduce the size of the uploaded supporting documents." },
        { status: 413 },
      );
    }

    const admin = createAdminSupabase();
    const { data: logEntry, error: insertError } = await admin
      .from("client_email_activity_log")
      .insert({
        client_id: parsedId.data,
        client_name: report.clientName,
        requested_by: authorization.user.id,
        recipient_email: parsedBody.data.recipient,
        subject: parsedBody.data.subject,
        status: "pending",
      })
      .select("id")
      .single();
    if (insertError) {
      console.error("Could not create client email activity record:", insertError);
      return NextResponse.json(
        { error: "Email sending is unavailable because its activity log could not be recorded. Apply the client transportation/report database migration." },
        { status: 503 },
      );
    }

    let providerMessageId: string;
    try {
      providerMessageId = await sendClientReportEmail({
        recipient: parsedBody.data.recipient,
        subject: parsedBody.data.subject,
        text: parsedBody.data.message,
        attachment: report.bytes,
        filename: `client-information-${report.clientName}.pdf`,
      });
    } catch (error) {
      const errorCode = error instanceof GmailApiError ? error.code : "GMAIL_REQUEST_FAILED";
      if (!(error instanceof GmailApiError)) {
        console.error("Gmail API request failed:", error);
      }
      const { error: updateError } = await admin
        .from("client_email_activity_log")
        .update({ status: "failed", error_code: errorCode, completed_at: new Date().toISOString() })
        .eq("id", logEntry.id);
      if (updateError) console.error("Could not mark the client email activity record failed:", updateError);

      const message = error instanceof GmailApiError
        ? error.message
        : "The email could not be sent because Gmail could not be reached.";
      const status = error instanceof GmailApiError && error.code === "NOT_CONFIGURED" ? 503 : 502;
      return NextResponse.json({ error: message }, { status });
    }

    const { error: updateError } = await admin
      .from("client_email_activity_log")
      .update({
        status: "sent",
        provider_message_id: providerMessageId,
        completed_at: new Date().toISOString(),
      })
      .eq("id", logEntry.id);
    if (updateError) {
      console.error("Gmail accepted the client report, but the activity record could not be completed:", updateError);
      return NextResponse.json({
        sent: true,
        warning: "Gmail accepted the email, but its activity record could not be updated. Check the email log before retrying.",
      });
    }

    return NextResponse.json({ sent: true, message: "Gmail accepted the email for delivery." });
  } catch (error) {
    if (error instanceof ClientReportError) {
      const status = error.code === "NOT_FOUND" ? 404 : error.code === "FILE_TOO_LARGE" ? 413 : 422;
      return NextResponse.json({ error: error.message }, { status });
    }
    console.error("Could not prepare or send the client information email:", error);
    return NextResponse.json({ error: "The client email could not be prepared." }, { status: 503 });
  }
}
