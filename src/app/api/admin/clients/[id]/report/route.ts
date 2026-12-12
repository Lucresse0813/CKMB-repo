import { NextResponse } from "next/server";
import { z } from "zod";
import { ClientReportError, generateClientInformationPdf } from "@/lib/client-report";
import { requireAdmin } from "@/lib/server/require-admin";

const clientIdSchema = z.string().uuid();

function safeFileName(name: string) {
  const slug = name
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `client-information-${slug || "record"}.pdf`;
}

export async function GET(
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

  try {
    const report = await generateClientInformationPdf(authorization.supabase, parsedId.data);
    const download = new URL(request.url).searchParams.get("download") === "1";
    return new Response(Buffer.from(report.bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeFileName(report.clientName)}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof ClientReportError) {
      const status = error.code === "NOT_FOUND" ? 404 : error.code === "FILE_TOO_LARGE" ? 413 : 422;
      return NextResponse.json({ error: error.message }, { status });
    }
    console.error("Could not generate the client information PDF:", error);
    return NextResponse.json({ error: "The client PDF could not be generated." }, { status: 503 });
  }
}
