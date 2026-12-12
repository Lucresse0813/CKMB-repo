import "server-only";

import { z } from "zod";

export class GmailApiError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_CONFIGURED" | "AUTHENTICATION_FAILED" | "SEND_FAILED",
  ) {
    super(message);
    this.name = "GmailApiError";
  }
}

function base64Url(value: Uint8Array | string) {
  const encoded = Buffer.from(value).toString("base64");
  return encoded.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function wrappedBase64(value: Uint8Array | string) {
  const encoded = Buffer.from(value).toString("base64");
  return encoded.match(/.{1,76}/g)?.join("\r\n") || "";
}

function safeAttachmentName(value: string) {
  return value.replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "client-information.pdf";
}

function encodeHeader(value: string) {
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function createMimeMessage({
  sender,
  recipient,
  subject,
  text,
  attachment,
  filename,
}: {
  sender: string;
  recipient: string;
  subject: string;
  text: string;
  attachment: Uint8Array;
  filename: string;
}) {
  const boundary = `client-report-${crypto.randomUUID()}`;
  const safeFilename = safeAttachmentName(filename);
  const message = [
    `From: DENR CENRO Kiamba <${sender}>`,
    `To: ${recipient}`,
    `Subject: ${encodeHeader(subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrappedBase64(text),
    `--${boundary}`,
    `Content-Type: application/pdf; name="${safeFilename}"`,
    `Content-Disposition: attachment; filename="${safeFilename}"`,
    "Content-Transfer-Encoding: base64",
    "",
    wrappedBase64(attachment),
    `--${boundary}--`,
    "",
  ].join("\r\n");
  return base64Url(message);
}

export async function sendClientReportEmail({
  recipient,
  subject,
  text,
  attachment,
  filename,
}: {
  recipient: string;
  subject: string;
  text: string;
  attachment: Uint8Array;
  filename: string;
}) {
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
  const sender = process.env.GMAIL_USER?.trim();
  if (!clientId || !clientSecret || !refreshToken || !sender) {
    throw new GmailApiError("Gmail API is not configured on the server.", "NOT_CONFIGURED");
  }
  const parsedSender = z.string().email().safeParse(sender);
  if (!parsedSender.success) {
    throw new GmailApiError("The Gmail sender address is invalid in server configuration.", "NOT_CONFIGURED");
  }

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  const tokenPayload = await tokenResponse.json() as {
    access_token?: string;
    error?: string;
  };
  if (!tokenResponse.ok || !tokenPayload.access_token) {
    throw new GmailApiError(
      "Gmail authorization failed. Check the server OAuth settings and refresh token.",
      "AUTHENTICATION_FAILED",
    );
  }

  const gmailResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tokenPayload.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      raw: createMimeMessage({ sender: parsedSender.data, recipient, subject, text, attachment, filename }),
    }),
    cache: "no-store",
  });
  const gmailPayload = await gmailResponse.json() as { id?: string; error?: { message?: string } };
  if (!gmailResponse.ok || !gmailPayload.id) {
    console.error("Gmail API did not accept the client report:", {
      status: gmailResponse.status,
      error: gmailPayload.error?.message,
    });
    throw new GmailApiError(
      "Gmail did not accept the message. Verify Gmail API access and the OAuth account.",
      "SEND_FAILED",
    );
  }

  return gmailPayload.id;
}
