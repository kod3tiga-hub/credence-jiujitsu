/**
 * Draws an invoice soft copy (A4, after the studio's template) with jsPDF and hands it to the
 * device. Imported only through `import()` from `useInvoiceDownload`, so neither jsPDF nor the
 * two logo images ever load until someone presses Download.
 *
 * Kept small on purpose: built-in Helvetica (no font is embedded), two greyscale PNGs of a few KB
 * each (the watermark is drawn once), stream compression on, and no jspdf-autotable - the
 * table is one row of lines and text. A typical file is well under 50 KB. Nothing is uploaded or
 * stored: the file is built in memory, saved, and released.
 */
import type { jsPDF as JsPdf } from "jspdf";
import type { InvoiceDocument } from "@/lib/invoiceDocument";
import { isStandaloneDisplay } from "@/lib/installApp";
import logoUrl from "@/assets/invoice/invoice-logo.png";
import watermarkUrl from "@/assets/invoice/invoice-watermark.png";

// Points on an A4 page (595 × 842), measured from the template.
const LEFT = 40;
const RIGHT = 556;
const INK: [number, number, number] = [17, 17, 17];
const MUTED: [number, number, number] = [85, 85, 85];
const RULE: [number, number, number] = [40, 40, 40];
const STAMP_COLOR: Record<"PAID" | "CANCELLED", [number, number, number]> = {
  PAID: [46, 125, 50],
  CANCELLED: [198, 40, 40],
};
// Table columns: left edges, and the right edge of TOTAL.
const COL = { package: 48, type: 281, duration: 340, start: 414, total: 551 };

async function loadPng(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("The invoice logo could not be loaded.");
  return new Uint8Array(await res.arrayBuffer());
}

/** Wraps `text` to `width` and keeps at most `maxLines`, ending the last kept line with "…". */
function wrap(doc: JsPdf, text: string, width: number, maxLines: number): string[] {
  const lines = doc.splitTextToSize(text, width) as string[];
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1].replace(/\s*\S*$/, "")}…`;
  return kept;
}

export async function buildInvoicePdf(model: InvoiceDocument): Promise<JsPdf> {
  const [{ jsPDF }, logo, watermark] = await Promise.all([import("jspdf"), loadPng(logoUrl), loadPng(watermarkUrl)]);
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  doc.setProperties({ title: model.title, subject: model.title, author: "Credence Jiu Jitsu", creator: "Credence Jiu Jitsu" });

  // Watermark first, so everything else sits on top of it.
  doc.addImage(watermark, "PNG", 148, 296, 305, 300, "watermark", "FAST");

  // Header - logo, INVOICE, rule.
  doc.addImage(logo, "PNG", 70, 18, 163, 33, "logo", "FAST");
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(42);
  doc.text("INVOICE", RIGHT, 92, { align: "right" });
  doc.setDrawColor(...RULE);
  doc.setLineWidth(0.8);
  doc.line(LEFT, 113, RIGHT + 2, 113);

  // Bill to (left) and number/date (right).
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  doc.text("INVOICE TO :", LEFT, 141);
  doc.setTextColor(...INK);
  doc.setFontSize(17);
  doc.text(wrap(doc, model.billTo.name, 300, 1)[0] ?? "", LEFT, 166);
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  model.billTo.lines.forEach((line, i) => doc.text(wrap(doc, line, 290, 1)[0] ?? "", LEFT, 192 + i * 19));
  doc.text(`Invoice No : ${model.invoiceNumber}`, RIGHT, 192, { align: "right" });
  doc.text(`Invoice Date : ${model.invoiceDate}`, RIGHT, 211, { align: "right" });

  // Table - header, rule, one row, rule.
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("PACKAGE", COL.package, 298);
  doc.text("TYPE", COL.type, 298);
  doc.text("DURATION", COL.duration, 298);
  doc.text("START", COL.start, 298);
  doc.text("TOTAL", COL.total, 298, { align: "right" });
  doc.setLineWidth(0.6);
  doc.line(LEFT, 310, RIGHT + 2, 310);
  doc.setFont("helvetica", "normal");
  const packageLines = wrap(doc, model.row.package, COL.type - COL.package - 12, 2);
  doc.text(packageLines, COL.package, 331);
  doc.text(model.row.type, COL.type, 331);
  doc.text(model.row.duration, COL.duration, 331);
  doc.text(model.row.start, COL.start, 331);
  doc.text(model.row.total, COL.total, 331, { align: "right" });
  const rowBottom = packageLines.length > 1 ? 362 : 350;
  doc.line(LEFT, rowBottom, RIGHT + 2, rowBottom);

  // Total (right).
  const totalTop = rowBottom + 36;
  doc.line(347, totalTop, RIGHT + 2, totalTop);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("Total :", 382, totalTop + 19);
  doc.text(model.total, COL.total, totalTop + 19, { align: "right" });
  doc.line(347, totalTop + 34, RIGHT + 2, totalTop + 34);

  // Notes and the profile-change note (left column).
  let y = totalTop + 3;
  doc.setFontSize(9.5);
  if (model.notes) {
    doc.setFont("helvetica", "bold");
    doc.text("Notes:", LEFT, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...MUTED);
    const notes = wrap(doc, model.notes, 280, 6);
    doc.text(notes, LEFT, y + 15);
    y += 15 + notes.length * 12 + 10;
    doc.setTextColor(...INK);
  }
  if (model.profileNote) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    const note = wrap(doc, model.profileNote, 280, 5);
    doc.text(note, LEFT, y);
    doc.setTextColor(...INK);
  }

  // PAID / CANCELLED stamp under the total.
  if (model.stamp) {
    const color = STAMP_COLOR[model.stamp.label];
    const top = totalTop + 56;
    doc.setDrawColor(...color);
    doc.setTextColor(...color);
    doc.setLineWidth(2);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    const boxW = doc.getTextWidth(model.stamp.label) + 28;
    doc.roundedRect(RIGHT - boxW, top, boxW, 36, 4, 4, "S");
    doc.text(model.stamp.label, RIGHT - boxW / 2, top + 25.5, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(wrap(doc, model.stamp.detail, 209, 3), RIGHT, top + 52, { align: "right" });
    doc.setTextColor(...INK);
    doc.setDrawColor(...RULE);
  }

  // TRANSFER TO under the total - an open invoice only (where a paid/cancelled one has its stamp).
  if (model.transferTo.length) {
    const x = 347;
    let ty = totalTop + 62;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...MUTED);
    doc.text("TRANSFER TO :", x, ty);
    ty += 18;
    for (const account of model.transferTo) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(...INK);
      doc.text(wrap(doc, `${account.bank}  ${account.number}`, RIGHT - x, 1)[0] ?? "", x, ty);
      if (account.holder) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.setTextColor(...MUTED);
        doc.text(wrap(doc, `a.n. ${account.holder}`, RIGHT - x, 1)[0] ?? "", x, ty + 13);
        ty += 33;
      } else {
        ty += 22;
      }
    }
    doc.setTextColor(...INK);
  }

  // Signer (left) and THANK YOU! (right).
  if (model.signer.name) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(20);
    doc.text(wrap(doc, model.signer.name, 180, 1)[0] ?? "", 140, 685, { align: "center" });
  }
  doc.setLineWidth(0.6);
  doc.line(50, 695, 231, 695);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  doc.text(model.signer.title, 140, 712, { align: "center" });
  doc.setTextColor(...INK);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.text("THANK YOU!", 547, 671, { align: "right" });

  // Footer.
  doc.setLineWidth(0.8);
  doc.line(LEFT, 750, RIGHT + 2, 750);
  doc.setFontSize(9.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...MUTED);
  if (model.footer.phone) doc.text(model.footer.phone, LEFT, 781);
  if (model.footer.address) doc.text(wrap(doc, model.footer.address, 175, 1)[0] ?? "", RIGHT + 2, 781, { align: "right" });
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...INK);
  doc.text(model.footer.website, 299, 781, { align: "center" });

  return doc;
}

/**
 * Hands the file to the device. An installed home-screen app (iPhone especially) cannot follow
 * a download link, so there it opens the share sheet; everywhere else it is a normal download.
 */
export async function saveInvoiceFile(blob: Blob, fileName: string): Promise<void> {
  if (isStandaloneDisplay() && typeof File !== "undefined" && navigator.canShare) {
    const file = new File([blob], fileName, { type: "application/pdf" });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: fileName });
        return;
      } catch (error) {
        if ((error as DOMException)?.name === "AbortError") return;
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Builds the PDF for `model` and saves it. */
export async function downloadInvoicePdf(model: InvoiceDocument): Promise<void> {
  const doc = await buildInvoicePdf(model);
  await saveInvoiceFile(doc.output("blob"), model.fileName);
}
