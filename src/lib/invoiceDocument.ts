/**
 * Invoice soft copy - what the downloadable PDF says, as plain data.
 *
 * The PDF is built in the browser on click from the invoice already on screen and is never stored:
 * an invoice's package, amount and dates are snapshots, so the same row always draws the same
 * document. `src/lib/invoicePdf.ts` draws this model; keeping the wording here keeps the drawing
 * code free of business rules.
 *
 * An invoice still to be paid carries the bank accounts from Site Settings, read at the moment of
 * the download - so every invoice, old or new, always shows the current accounts.
 */
import type { PaymentInvoice } from "@/services/memberships/invoiceService";
import { reasonWithNote } from "@/lib/cancelReasons";
import { invoicePeriodLabel } from "@/lib/invoiceStatus";
import { isPlaceholderEmail } from "@/lib/placeholderEmail";
import { localPhoneDigits } from "@/lib/phoneNumber";
import type { BankAccount } from "@/lib/bankAccounts";

export const INVOICE_SIGNER_KEY = "invoice_signer";
export const DEFAULT_SIGNER_TITLE = "Administrator";
export const INVOICE_WEBSITE = "credencejiujitsu.com";

export interface InvoiceSigner {
  name: string;
  title: string;
}

/** `site_settings.invoice_signer` (JSON text) → the signer; a broken or empty value gives a blank name. */
export function parseInvoiceSigner(value: unknown): InvoiceSigner {
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value || "{}");
    } catch {
      raw = {};
    }
  }
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    name: String(obj.name ?? "").trim(),
    title: String(obj.title ?? "").trim() || DEFAULT_SIGNER_TITLE,
  };
}

export interface AcademyFooter {
  phone: string;
  website: string;
  address: string;
}

export interface InvoiceStamp {
  label: "PAID" | "CANCELLED";
  detail: string;
}

export interface InvoiceDocument {
  fileName: string;
  title: string;
  invoiceNumber: string;
  invoiceDate: string;
  billTo: { name: string; lines: string[] };
  row: { package: string; type: string; duration: string; start: string; total: string };
  total: string;
  notes: string | null;
  stamp: InvoiceStamp | null;
  /** Set when the billed profile changed after the invoice was issued. */
  profileNote: string | null;
  /** Where to pay - only while the invoice is still open (no stamp), at most MAX_TRANSFER_ACCOUNTS. */
  transferTo: BankAccount[];
  signer: InvoiceSigner;
  footer: AcademyFooter;
}

const JAKARTA = "Asia/Jakarta";

/** "February 5, 2025" - a timestamp read on the Jakarta calendar. */
export function longDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00+07:00` : iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone: JAKARTA, month: "long", day: "numeric", year: "numeric" }).format(d);
}

/** "Feb 10, 2025" - a YYYY-MM-DD day. */
export function shortDate(ymd: string | null | undefined): string {
  if (!ymd) return "";
  const d = new Date(`${ymd.slice(0, 10)}T12:00:00+07:00`);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone: JAKARTA, month: "short", day: "numeric", year: "numeric" }).format(d);
}

/** "Rp1.800.000" - the template's form (Helvetica has no narrow no-break space). */
export function invoiceAmount(amount: number): string {
  const n = Math.round(Number(amount) || 0);
  // id-ID may group with a (narrow) no-break space on some engines - keep digits and dots only.
  return `Rp${n.toLocaleString("id-ID").replace(/\s/g, "")}`;
}

/** "+6281234567890" / "0812…" → "0812-3456-7890" (the template's form); anything short is left as typed. */
export function displayPhone(value: string | null | undefined): string {
  const digits = localPhoneDigits(value);
  if (digits.length < 8) return (value ?? "").trim();
  const local = `0${digits}`;
  return [local.slice(0, 4), local.slice(4, 8), local.slice(8)].filter(Boolean).join("-");
}

/** The last two parts of the street address - "Kelapa Gading Barat, Jakarta Utara". */
export function shortAddress(address: string | null | undefined, city?: string | null): string {
  const parts = (address ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) return parts.slice(-2).join(", ");
  return [parts[0], city].filter(Boolean).join(", ");
}

/** TYPE column: the package's audience, else whether a child is billed. */
export function invoiceTypeLabel(audience: string | null | undefined, hasChild: boolean): string {
  const a = (audience ?? "").toLowerCase();
  if (a.startsWith("kid")) return "Child";
  if (a.startsWith("adult")) return "Adult";
  return hasChild ? "Child" : "Adult";
}

const sameText = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

const realEmail = (email: string | null | undefined) => (email && !isPlaceholderEmail(email) ? email.trim() : "");

/**
 * The note printed when the member's profile changed after the invoice was issued, naming what
 * changed and what the invoice was issued to. Null when nothing changed, or for an invoice
 * without a saved copy.
 */
export function profileChangeNote(invoice: PaymentInvoice): string | null {
  const was = invoice.issuedTo;
  if (!was || (!was.name && !was.email && !was.phone && !was.childName)) return null;

  const changed: string[] = [];
  const before: string[] = [];
  if (was.name && !sameText(was.name, invoice.memberName)) {
    changed.push("name");
    before.push(was.name);
  }
  if (realEmail(was.email) && !sameText(realEmail(was.email), realEmail(invoice.memberEmail))) {
    changed.push("email");
    before.push(realEmail(was.email));
  }
  if (was.phone && localPhoneDigits(was.phone) !== localPhoneDigits(invoice.memberPhone)) {
    changed.push("phone");
    before.push(displayPhone(was.phone));
  }
  if (was.childName && invoice.childName && !sameText(was.childName, invoice.childName)) {
    changed.push("child's name");
    before.push(`child ${was.childName}`);
  }
  if (!changed.length) return null;

  const list = changed.length === 1 ? changed[0] : `${changed.slice(0, -1).join(", ")} and ${changed[changed.length - 1]}`;
  return (
    `Billing details updated: the member changed their ${list} in their profile after this invoice was issued. ` +
    `Originally issued to ${before.join(" · ")}.`
  );
}

function stampFor(invoice: PaymentInvoice): InvoiceStamp | null {
  if (invoice.status === "paid") {
    return { label: "PAID", detail: invoice.paidAt ? `Paid on ${longDate(invoice.paidAt)}` : "Paid" };
  }
  if (invoice.status === "cancelled") {
    const when = invoice.cancelledAt ? `Cancelled on ${longDate(invoice.cancelledAt)}` : "Cancelled";
    const reason = reasonWithNote(invoice.cancelReason, invoice.cancelNote);
    return { label: "CANCELLED", detail: reason ? `${when}: ${reason}` : when };
  }
  return null;
}

/** More accounts would not fit the block under the total. */
export const MAX_TRANSFER_ACCOUNTS = 4;

export function invoiceFileName(invoiceNumber: string): string {
  return `Credence-Invoice-${invoiceNumber.replace(/[^A-Za-z0-9-]/g, "")}.pdf`;
}

export function buildInvoiceDocument(
  invoice: PaymentInvoice,
  ctx: { signer: InvoiceSigner; footer: AcademyFooter; bankAccounts?: BankAccount[] },
): InvoiceDocument {
  const hasChild = !!invoice.childMemberId;
  const name = hasChild ? `${invoice.memberName} (parent)` : invoice.memberName;
  const lines = [realEmail(invoice.memberEmail), displayPhone(invoice.memberPhone)].filter(Boolean);
  if (hasChild && invoice.childName) lines.push(`Child Name : ${invoice.childName}`);
  const total = invoiceAmount(invoice.amount);
  const stamp = stampFor(invoice);

  return {
    fileName: invoiceFileName(invoice.invoiceNumber),
    title: `Invoice ${invoice.invoiceNumber}`,
    invoiceNumber: `#${invoice.invoiceNumber}`,
    invoiceDate: longDate(invoice.createdAt),
    billTo: { name, lines },
    row: {
      package: invoice.planName,
      type: invoiceTypeLabel(invoice.planAudience, hasChild),
      duration: invoicePeriodLabel(invoice.planType, invoice.durationMonths, { durationDays: invoice.durationDays, visits: invoice.visits }),
      start: shortDate(invoice.startDate),
      total,
    },
    total,
    notes: invoice.notes?.trim() || null,
    stamp,
    // A paid or cancelled invoice needs no transfer.
    transferTo: stamp ? [] : (ctx.bankAccounts ?? []).slice(0, MAX_TRANSFER_ACCOUNTS),
    profileNote: profileChangeNote(invoice),
    signer: ctx.signer,
    footer: ctx.footer,
  };
}
