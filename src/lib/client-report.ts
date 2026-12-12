import "server-only";

import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
} from "pdf-lib";
import type { createServerSupabase } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createServerSupabase>>;
type ClientRecord = {
  id: string;
  full_name: string;
  contact_number: string;
  gender: string;
  address: string;
  profile_url: string | null;
  forest_product_type: string | null;
  quantity: number | string | null;
  measurement_unit: "BF" | "M3";
  vehicle_type: string | null;
  plate_number: string | null;
  destination: string | null;
  consignee: string | null;
  approved_by_name: string;
  registered_by: string;
  last_modified_by: string | null;
  created_at: string;
  updated_at: string;
};
type ClientDocument = {
  id: string;
  name: string;
  file_path: string;
  mime_type: string | null;
  created_at: string;
};

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 42;
const MAX_SOURCE_BYTES = 16 * 1024 * 1024;
const CONTENT_BOTTOM = PAGE_HEIGHT - 68;
const COLORS = {
  ink: rgb(0.1, 0.14, 0.12),
  muted: rgb(0.34, 0.4, 0.37),
  green: rgb(0.09, 0.3, 0.21),
  lightGreen: rgb(0.9, 0.95, 0.91),
  line: rgb(0.82, 0.87, 0.83),
  white: rgb(1, 1, 1),
};

export class ClientReportError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_FOUND" | "FILE_UNAVAILABLE" | "FILE_TOO_LARGE" | "UNSUPPORTED_FILE",
  ) {
    super(message);
    this.name = "ClientReportError";
  }
}

function printableText(value: string) {
  return value
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
}

function wrapText(value: string, font: PDFFont, size: number, maxWidth: number) {
  const words = printableText(value).split(/\s+/).filter(Boolean);
  if (words.length === 0) return ["Not recorded"];

  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

function drawTopText(
  page: ReturnType<PDFDocument["addPage"]>,
  value: string,
  x: number,
  top: number,
  font: PDFFont,
  size: number,
  color = COLORS.ink,
) {
  page.drawText(printableText(value), {
    x,
    y: PAGE_HEIGHT - top - size,
    font,
    size,
    color,
  });
}

function drawSectionHeader(
  page: ReturnType<PDFDocument["addPage"]>,
  title: string,
  top: number,
  bold: PDFFont,
) {
  page.drawRectangle({
    x: MARGIN,
    y: PAGE_HEIGHT - top - 23,
    width: PAGE_WIDTH - MARGIN * 2,
    height: 23,
    color: COLORS.lightGreen,
  });
  drawTopText(page, title.toUpperCase(), MARGIN + 9, top + 5, bold, 10, COLORS.green);
}

function fieldLines(value: string | null | undefined, font: PDFFont, size: number, width: number) {
  return wrapText(value?.trim() || "Not recorded", font, size, width);
}

function drawField(
  page: ReturnType<PDFDocument["addPage"]>,
  label: string,
  value: string | null | undefined,
  x: number,
  top: number,
  width: number,
  regular: PDFFont,
  bold: PDFFont,
) {
  const lines = fieldLines(value, regular, 10, width);
  drawTopText(page, label.toUpperCase(), x, top, bold, 7.5, COLORS.muted);
  lines.forEach((line, index) => {
    drawTopText(page, line, x, top + 12 + index * 13, regular, 10);
  });
  return 12 + lines.length * 13 + 7;
}

function addContinuationPage(pdf: PDFDocument, bold: PDFFont, regular: PDFFont) {
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  drawTopText(page, "DENR CENRO KIAMBA", MARGIN, 32, bold, 10, COLORS.green);
  drawTopText(page, "CLIENT INFORMATION AND TRANSPORTATION DETAILS", MARGIN, 49, bold, 13);
  drawTopText(page, "CONTINUED", MARGIN, 68, regular, 8, COLORS.muted);
  return { page, top: 94 };
}

function embedImage(pdf: PDFDocument, bytes: Uint8Array): Promise<PDFImage> {
  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  if (isPng) return pdf.embedPng(bytes);

  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (isJpeg) return pdf.embedJpg(bytes);

  throw new ClientReportError("An uploaded image is not a supported JPEG or PNG file.", "UNSUPPORTED_FILE");
}

function drawContainedImage(
  page: ReturnType<PDFDocument["addPage"]>,
  image: PDFImage,
  x: number,
  top: number,
  width: number,
  height: number,
) {
  const scale = Math.min(width / image.width, height / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  page.drawImage(image, {
    x: x + (width - drawWidth) / 2,
    y: PAGE_HEIGHT - top - height + (height - drawHeight) / 2,
    width: drawWidth,
    height: drawHeight,
  });
}

function drawFooter(
  page: ReturnType<PDFDocument["addPage"]>,
  pageNumber: number,
  totalPages: number,
  generatedAt: string,
  regular: PDFFont,
) {
  page.drawLine({
    start: { x: MARGIN, y: 48 },
    end: { x: PAGE_WIDTH - MARGIN, y: 48 },
    thickness: 0.6,
    color: COLORS.line,
  });
  page.drawText(printableText(`Generated ${generatedAt}`), {
    x: MARGIN,
    y: 32,
    font: regular,
    size: 7,
    color: COLORS.muted,
  });
  const pageText = `Page ${pageNumber} of ${totalPages}`;
  page.drawText(pageText, {
    x: PAGE_WIDTH - MARGIN - regular.widthOfTextAtSize(pageText, 7),
    y: 32,
    font: regular,
    size: 7,
    color: COLORS.muted,
  });
}

async function downloadPrivateFile(
  supabase: ServerSupabase,
  path: string,
  fileName: string,
  budget: { bytes: number },
) {
  const { data, error } = await supabase.storage.from("client-files").download(path);
  if (error || !data) {
    console.error(`Could not download client report file "${fileName}":`, error?.message || "No file returned");
    throw new ClientReportError(`The uploaded file "${fileName}" is unavailable.`, "FILE_UNAVAILABLE");
  }
  if (budget.bytes + data.size > MAX_SOURCE_BYTES) {
    throw new ClientReportError(
      "The combined profile photo and supporting documents exceed the 16 MB report limit.",
      "FILE_TOO_LARGE",
    );
  }
  budget.bytes += data.size;
  return new Uint8Array(await data.arrayBuffer());
}

export async function generateClientInformationPdf(supabase: ServerSupabase, clientId: string) {
  const { data: clientData, error: clientError } = await supabase
    .from("clients")
    .select("*")
    .eq("id", clientId)
    .maybeSingle();
  if (clientError) throw clientError;
  if (!clientData) {
    throw new ClientReportError("The client profile was not found.", "NOT_FOUND");
  }

  const client = clientData as ClientRecord;
  const { data: documentData, error: documentsError } = await supabase
    .from("client_documents")
    .select("id, name, file_path, mime_type, created_at")
    .eq("client_id", clientId)
    .order("created_at", { ascending: true });
  if (documentsError) throw documentsError;
  const documents = (documentData || []) as ClientDocument[];

  const pdf = await PDFDocument.create();
  pdf.setTitle("Client Information and Transportation Details");
  pdf.setSubject(`Client information for ${client.full_name}`);
  pdf.setCreator("DENR CENRO Kiamba Client Management System");
  pdf.setProducer("DENR CENRO Kiamba Client Management System");

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const generatedAt = new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Manila",
  }).format(new Date());
  const budget = { bytes: 0 };
  let page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let cursor = 0;

  drawTopText(page, "DEPARTMENT OF ENVIRONMENT AND NATURAL RESOURCES", MARGIN, 32, bold, 9, COLORS.green);
  drawTopText(page, "CENRO KIAMBA", MARGIN, 48, bold, 11, COLORS.green);
  page.drawLine({
    start: { x: MARGIN, y: PAGE_HEIGHT - 68 },
    end: { x: PAGE_WIDTH - MARGIN, y: PAGE_HEIGHT - 68 },
    thickness: 1.2,
    color: COLORS.green,
  });
  drawTopText(page, "CLIENT INFORMATION AND", MARGIN, 82, bold, 15);
  drawTopText(page, "TRANSPORTATION DETAILS", MARGIN, 101, bold, 15);
  drawTopText(page, `Generated: ${generatedAt}`, MARGIN, 124, regular, 8, COLORS.muted);

  drawSectionHeader(page, "Client Personal Information", 151, bold);
  const profileImage = client.profile_url
    ? await embedImage(pdf, await downloadPrivateFile(supabase, client.profile_url, "profile photo", budget))
    : null;
  const photoX = PAGE_WIDTH - MARGIN - 112;
  const photoTop = 184;
  page.drawRectangle({
    x: photoX,
    y: PAGE_HEIGHT - photoTop - 132,
    width: 112,
    height: 132,
    borderColor: COLORS.line,
    borderWidth: 0.8,
    color: COLORS.white,
  });
  if (profileImage) {
    drawContainedImage(page, profileImage, photoX + 5, photoTop + 5, 102, 122);
  } else {
    drawTopText(page, "No profile photo", photoX + 12, photoTop + 61, regular, 8, COLORS.muted);
  }

  const personalWidth = photoX - MARGIN - 18;
  let personalTop = 184;
  for (const [label, value] of [
    ["Full Name", client.full_name],
    ["Client ID", client.id],
    ["Contact Number", client.contact_number],
    ["Gender", client.gender],
    ["Address", client.address],
    ["Registration Date", new Date(client.created_at).toLocaleDateString("en-PH", { timeZone: "Asia/Manila" })],
  ]) {
    personalTop += drawField(page, label, value, MARGIN, personalTop, personalWidth, regular, bold);
  }
  cursor = Math.max(331, personalTop + 12);

  const sectionFields = (
    title: string,
    fields: Array<[string, string | null | undefined]>,
  ) => {
    if (cursor + 70 > CONTENT_BOTTOM) {
      const continuation = addContinuationPage(pdf, bold, regular);
      page = continuation.page;
      cursor = continuation.top;
    }
    drawSectionHeader(page, title, cursor, bold);
    cursor += 34;
    const columnGap = 24;
    const columnWidth = (PAGE_WIDTH - MARGIN * 2 - columnGap) / 2;
    for (let index = 0; index < fields.length; index += 2) {
      const left = fields[index];
      const right = fields[index + 1];
      const leftLines = fieldLines(left[1], regular, 10, columnWidth);
      const rightLines = right ? fieldLines(right[1], regular, 10, columnWidth) : [];
      const rowHeight = Math.max(leftLines.length, rightLines.length) * 13 + 19;
      if (cursor + rowHeight > CONTENT_BOTTOM) {
        const continuation = addContinuationPage(pdf, bold, regular);
        page = continuation.page;
        cursor = continuation.top;
      }
      drawField(page, left[0], left[1], MARGIN, cursor, columnWidth, regular, bold);
      if (right) drawField(page, right[0], right[1], MARGIN + columnWidth + columnGap, cursor, columnWidth, regular, bold);
      cursor += rowHeight;
    }
    cursor += 8;
  };

  const quantity = client.quantity == null ? null : Number(client.quantity).toLocaleString("en-PH");
  const unitLabel = client.measurement_unit === "M3" ? "Cubic Meter (m³)" : "Board Feet (BF)";
  sectionFields("Forest Product Information", [
    ["Type of Forest Product", client.forest_product_type],
    ["Quantity and Unit", quantity == null ? null : `${quantity} ${unitLabel}`],
  ]);
  sectionFields("Transportation and Shipment Information", [
    ["Type of Vehicle", client.vehicle_type],
    ["Plate Number", client.plate_number],
    ["Place of Destination", client.destination],
    ["Consignee", client.consignee],
  ]);
  sectionFields("Approval and Registration", [
    ["Approved By", client.approved_by_name],
    ["Registered By Account ID", client.registered_by],
    ["Last Modified By Account ID", client.last_modified_by],
    ["Last Updated", new Date(client.updated_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })],
  ]);

  const signTop = Math.min(cursor + 20, CONTENT_BOTTOM - 55);
  page.drawLine({
    start: { x: MARGIN, y: PAGE_HEIGHT - signTop - 32 },
    end: { x: MARGIN + 190, y: PAGE_HEIGHT - signTop - 32 },
    thickness: 0.7,
    color: COLORS.line,
  });
  drawTopText(page, "Signature / Verification", MARGIN, signTop - 1, regular, 8, COLORS.muted);

  for (const document of documents) {
    const bytes = await downloadPrivateFile(supabase, document.file_path, document.name, budget);
    const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
    if (isPdf) {
      let embeddedPages;
      try {
        embeddedPages = await pdf.embedPdf(bytes);
      } catch (error) {
        console.error(`Could not embed client PDF "${document.name}":`, error);
        throw new ClientReportError(`The uploaded PDF "${document.name}" could not be opened.`, "UNSUPPORTED_FILE");
      }
      embeddedPages.forEach((embeddedPage, index) => {
        const documentPage = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
        const pageLabel = embeddedPages.length > 1
          ? `${document.name} (${index + 1}/${embeddedPages.length})`
          : document.name;
        drawTopText(documentPage, "SUPPORTING DOCUMENT", MARGIN, 32, bold, 9, COLORS.green);
        drawTopText(documentPage, pageLabel, MARGIN, 50, bold, 11);
        drawTopText(
          documentPage,
          `Uploaded ${new Date(document.created_at).toLocaleDateString("en-PH", { timeZone: "Asia/Manila" })}`,
          MARGIN,
          68,
          regular,
          8,
          COLORS.muted,
        );
        const box = { x: MARGIN, top: 94, width: PAGE_WIDTH - MARGIN * 2, height: PAGE_HEIGHT - 174 };
        const scale = Math.min(box.width / embeddedPage.width, box.height / embeddedPage.height);
        const width = embeddedPage.width * scale;
        const height = embeddedPage.height * scale;
        documentPage.drawPage(embeddedPage, {
          x: box.x + (box.width - width) / 2,
          y: PAGE_HEIGHT - box.top - box.height + (box.height - height) / 2,
          width,
          height,
        });
      });
      continue;
    }

    const image = await embedImage(pdf, bytes);
    const documentPage = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    drawTopText(documentPage, "SUPPORTING DOCUMENT", MARGIN, 32, bold, 9, COLORS.green);
    drawTopText(documentPage, document.name, MARGIN, 50, bold, 11);
    drawTopText(
      documentPage,
      `Uploaded ${new Date(document.created_at).toLocaleDateString("en-PH", { timeZone: "Asia/Manila" })}`,
      MARGIN,
      68,
      regular,
      8,
      COLORS.muted,
    );
    drawContainedImage(
      documentPage,
      image,
      MARGIN,
      94,
      PAGE_WIDTH - MARGIN * 2,
      PAGE_HEIGHT - 174,
    );
  }

  const pages = pdf.getPages();
  pages.forEach((pdfPage, index) => drawFooter(pdfPage, index + 1, pages.length, generatedAt, regular));
  const bytes = await pdf.save();
  return { bytes, clientName: client.full_name };
}
