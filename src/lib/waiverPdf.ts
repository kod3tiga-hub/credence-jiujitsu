/**
 * The signed copy of a waiver, drawn with jsPDF in the browser on
 * click - nothing is uploaded or stored. Import it only through `import`, so jsPDF loads when someone
 * presses Download. Adult: Profile; child: Family; staff: Member Detail.
 *
 * The page carries the evidence the database recorded (who, for whom, when, version, method, IP,
 * device, assisted by) and the text the waiver covers, with the fingerprint check: whether the text
 * printed now is still the one that was signed.
 */
import type { jsPDF as JsPdf } from "jspdf";
import { formatDateTimeJakarta } from "@/lib/format";
import { richTextToPlain, type WaiverDocumentPart } from "@/lib/waiverText";
import { saveInvoiceFile } from "@/lib/invoicePdf";

export interface SignedWaiverModel {
  /** The person the waiver covers. */
  memberName: string;
  signerName: string;
  /** True when the signer signed on a child's behalf. */
  onBehalf: boolean;
  signedAt: string;
  version: string;
  kind: "drawn" | "typed";
  typedName: string | null;
  /** The drawn signature as a PNG (fetched through its signed URL), null for a typed one. */
  imagePng: Uint8Array | null;
  textHash: string;
  /** SHA-256 of the text printed below, to compare with `textHash`. */
  currentTextHash: string;
  parts: WaiverDocumentPart[];
  assistedByName: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}

const LEFT = 48;
const RIGHT = 547;
const WIDTH = RIGHT - LEFT;
const BOTTOM = 800;
const INK: [number, number, number] = [17, 17, 17];
const MUTED: [number, number, number] = [90, 90, 90];

export function waiverFileName(model: Pick<SignedWaiverModel, "memberName" | "version">): string {
  const name = model.memberName.replace(/[^\p{L}\p{N} .-]/gu, "").trim() || "member";
  return `Credence waiver - ${name} - ${model.version}.pdf`;
}

export async function buildWaiverPdf(model: SignedWaiverModel): Promise<JsPdf> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const title = `Signed waiver — ${model.memberName}`;
  doc.setProperties({ title, subject: title, author: "Credence Jiu Jitsu", creator: "Credence Jiu Jitsu" });
  let y = 60;

  const ensure = (needed: number) => {
    if (y + needed <= BOTTOM) return;
    doc.addPage();
    y = 56;
  };
  const write = (text: string, opts: { size?: number; bold?: boolean; color?: [number, number, number]; gap?: number } = {}) => {
    doc.setFont("helvetica", opts.bold ? "bold" : "normal");
    doc.setFontSize(opts.size ?? 10);
    doc.setTextColor(...(opts.color ?? INK));
    const lines = doc.splitTextToSize(text, WIDTH) as string[];
    const lineHeight = (opts.size ?? 10) * 1.35;
    for (const line of lines) {
      ensure(lineHeight);
      doc.text(line, LEFT, y);
      y += lineHeight;
    }
    y += opts.gap ?? 0;
  };

  write("Credence Jiu Jitsu", { size: 11, bold: true, color: MUTED });
  write("Signed Waiver", { size: 22, bold: true, gap: 6 });
  write("Membership Terms and Conditions (including the training waiver) and Privacy Policy", { size: 10, color: MUTED, gap: 10 });

  const rows: [string, string][] = [
    ["Signed for", model.memberName],
    ["Signed by", model.onBehalf ? `${model.signerName}, as parent or guardian` : model.signerName],
    ["Signed at", `${formatDateTimeJakarta(model.signedAt)} WIB`],
    ["Waiver version", model.version],
    ["Signature", model.kind === "drawn" ? "Drawn on screen" : "Full name typed"],
  ];
  if (model.assistedByName) rows.push(["Assisted by", `${model.assistedByName} (front desk)`]);
  if (model.ipAddress) rows.push(["IP address", model.ipAddress]);
  if (model.userAgent) rows.push(["Device", model.userAgent]);
  rows.push(["Text fingerprint", `SHA-256 ${model.textHash}`]);
  for (const [label, value] of rows) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...MUTED);
    ensure(14);
    doc.text(label, LEFT, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...INK);
    const lines = doc.splitTextToSize(value, WIDTH - 120) as string[];
    lines.forEach((line, i) => {
      if (i > 0) ensure(13.5);
      doc.text(line, LEFT + 120, y);
      if (i < lines.length - 1) y += 13.5;
    });
    y += 18;
  }

  const matches = model.currentTextHash === model.textHash;
  write(
    matches
      ? "The text below is the text that was signed (its fingerprint matches)."
      : "The text below has changed since this waiver was signed: its fingerprint no longer matches the one recorded above.",
    { size: 9, color: MUTED, gap: 8 },
  );

  // The signature.
  ensure(110);
  doc.setDrawColor(200, 200, 200);
  doc.setLineWidth(0.6);
  doc.rect(LEFT, y, 260, 90);
  if (model.kind === "drawn" && model.imagePng) {
    doc.addImage(model.imagePng, "PNG", LEFT + 8, y + 6, 244, 78, undefined, "FAST");
  } else {
    doc.setFont("times", "italic");
    doc.setFontSize(26);
    doc.setTextColor(...INK);
    doc.text(model.typedName ?? model.signerName, LEFT + 12, y + 55, { maxWidth: 236 });
  }
  y += 112;

  // The text the waiver covers.
  for (const part of model.parts) {
    ensure(40);
    write(part.title, { size: 14, bold: true, gap: 4 });
    for (const section of part.sections) {
      if (section.heading.trim()) write(section.heading.trim(), { size: 11, bold: true, gap: 2 });
      const body = richTextToPlain(section.content);
      if (body) write(body, { size: 9.5, gap: 8 });
    }
  }
  return doc;
}

export async function downloadWaiverPdf(model: SignedWaiverModel): Promise<void> {
  const doc = await buildWaiverPdf(model);
  await saveInvoiceFile(doc.output("blob"), waiverFileName(model));
}
