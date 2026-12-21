/**
 * Invoice (tagihan) vocabulary and rules - the single source for every invoice badge, filter
 * and button in the admin panel and the member portal.
 *
 * The database decides every transition (`create_payment_invoice`, `submit_invoice_payment`,
 * `verify_invoice_payment`, `deny_invoice_payment`, `cancel_payment_invoice`,
 * `admin_record_payment`). These helpers only
 * mirror those rules so the screen offers the buttons the server will accept.
 *
 *   unpaid upload► waiting_verification verify► paid
 *     │ ▲                     │ deny
 *     │ └ upload again  denied
 *     └─cancel─► cancelled ◄─cancel─┘
 *
 */

import type { StatusTone } from "@/lib/statusTone";
import { OfflineError } from "@/lib/offline";
import { isVisitPass } from "@/lib/membershipStatus";

export const INVOICE_STATUSES = ["unpaid", "waiting_verification", "paid", "denied", "cancelled"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export interface InvoiceStatusMeta {
  status: InvoiceStatus;
  label: string;
  /** Colour = who acts next (`src/lib/statusTone.ts`), rendered by `StatusChip`. */
  tone: StatusTone;
}

const META: Record<InvoiceStatus, InvoiceStatusMeta> = {
  unpaid: { status: "unpaid", label: "Unpaid", tone: "info" },
  waiting_verification: { status: "waiting_verification", label: "Waiting for Verification", tone: "warning" },
  paid: { status: "paid", label: "Paid", tone: "success" },
  denied: { status: "denied", label: "Declined", tone: "error" },
  cancelled: { status: "cancelled", label: "Cancelled", tone: "error" },
};

export function toInvoiceStatus(status: string | null | undefined): InvoiceStatus {
  return (INVOICE_STATUSES as readonly string[]).includes(status ?? "") ? (status as InvoiceStatus) : "unpaid";
}

export function invoiceStatusMeta(status: string | null | undefined): InvoiceStatusMeta {
  return META[toInvoiceStatus(status)];
}

/** `?status=` on Payments → Invoices (Ask's Unpaid invoices opens it with `unpaid`); anything else = all. */
export const invoiceStatusFilterFromUrl = (value: string | null): "all" | InvoiceStatus =>
  (INVOICE_STATUSES as readonly string[]).includes(value ?? "") ? (value as InvoiceStatus) : "all";

/** The invoices the Invoices tab lists under one status filter, and the count Ask gives for it. */
export const invoicesWithStatus = <T extends { status: string }>(invoices: readonly T[], status: "all" | InvoiceStatus): T[] =>
  status === "all" ? [...invoices] : invoices.filter((i) => i.status === status);

export const INVOICE_STATUS_FILTER_OPTIONS: { value: "all" | InvoiceStatus; label: string }[] = [
  { value: "all", label: "All Statuses" },
  ...INVOICE_STATUSES.map((s) => ({ value: s, label: META[s].label })),
];

/** The member may upload a proof (first time, or again after a denial). */
export const canUploadProof = (status: string | null | undefined) => ["unpaid", "denied"].includes(status ?? "");

/** The admin may cancel it - a wrong invoice. A proof under review must be decided first. */
export const canCancelInvoice = (status: string | null | undefined) => ["unpaid", "denied"].includes(status ?? "");

/** The admin may settle it with a payment taken at the desk. */
export const canRecordDeskPayment = canCancelInvoice;

/** Still asks something of someone: the member (pay) or the admin (verify). */
export const isOpenInvoice = (status: string | null | undefined) =>
  ["unpaid", "waiting_verification", "denied"].includes(status ?? "");

/** Minimum length of a typed (Other) denial or cancellation reason - the functions refuse anything shorter. */
export const INVOICE_REASON_MIN = 5;

/** What a package was worth when issued, as the invoice remembers it (`*_snapshot`). */
export interface InvoicePackageTerms {
  durationDays?: number | null;
  /** The visits of a Visit Pass; null for a package counted by time and for an invoice issued before the Visit Pass. */
  visits?: number | null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * "1 month", "3 months", "One class", "2 visits · 30 days". A Visit Pass issued
 * carries no visits (`daily_pass` reads "One class").
 */
export function invoicePeriodLabel(
  planType: string | null | undefined,
  durationMonths: number | null | undefined,
  terms: InvoicePackageTerms = {},
): string {
  if (isVisitPass({ plan_type: planType })) {
    const { visits, durationDays } = terms;
    if (visits == null) return planType === "daily_pass" ? "One class" : "Visit Pass";
    if (visits === 1 && durationDays === 1) return "One class";
    const validity = durationDays
      ? plural(durationDays, "day", "days")
      : durationMonths
        ? plural(durationMonths, "month", "months")
        : "no end date";
    return `${plural(visits, "visit", "visits")} · ${validity}`;
  }
  const months = Math.max(1, durationMonths || 1);
  return plural(months, "month", "months");
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The end date a fresh membership from this invoice would get - the rule of SQL
 * `invoice_apply_membership()` (`plan_end_date()`): a plan ends after its days or its months
 * (Postgres clamps to the month's last day, so Jan 31 + 1 month = Feb 28/29). A plan still running
 * is extended from its own end instead, so this is the estimate shown before payment.
 */
export function estimatedEndDate(
  startYmd: string,
  planType: string | null | undefined,
  durationMonths: number | null | undefined,
  durationDays?: number | null,
): string | null {
  const [y, m, d] = startYmd.slice(0, 10).split("-").map(Number);
  const visitPass = isVisitPass({ plan_type: planType });
  // A Visit Pass: start + its days; its months when it has
  // those; no validity at all = no end date (null).
  const days = durationDays ?? (planType === "daily_pass" ? 1 : null);
  if (days) {
    const next = new Date(Date.UTC(y, m - 1, d + days));
    return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
  }
  if (visitPass && !durationMonths) return null;
  const months = Math.max(1, durationMonths || 1);
  const total = m - 1 + months;
  const year = y + Math.floor(total / 12);
  const month = total % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${pad(month + 1)}-${pad(Math.min(d, lastDay))}`;
}

/**
 * The wording the invoice functions raise. Each one is written for the person who sees it, so
 * the screen shows it as it is; anything else becomes a generic line.
 */
export const SERVER_INVOICE_MESSAGES = [
  "Payments are recorded through an invoice.",
  "This payment belongs to a paid invoice and cannot be deleted.",
  "This package still has open invoices. Cancel them before deleting the package.",
  "Member not found.",
  "Invoices can only be created for members.",
  "This child is not managed by the selected account.",
  "This invoice has no membership package.",
  "Selected package is missing a target audience (adults/kids). Please update the package settings.",
  "Not permitted: you need admin access, or a sub-admin grant covering invoices.",
  "Select an active package.",
  "A free trial is granted from the member page, not invoiced.",
  // A Visit Pass bought by the member themselves (buy_visit_pass).
  "This package is not sold online. Ask the academy for an invoice.",
  "Enter an amount of 0 or more.",
  "This member already has an open invoice for this package.",
  "Your session has expired. Please sign in again.",
  "Invoice not found.",
  "This invoice is not waiting for a payment proof.",
  "Select a payment method.",
  "Enter the date you paid (today or earlier).",
  "Attach the payment proof file.",
  "Not permitted: you need admin access, or a sub-admin grant covering payments.",
  "Payment not found.",
  "This submission has already been processed.",
  "This invoice has no membership package. Cancel it and create a new one.",
  "A reason of at least 5 characters is required.",
  "Only an unpaid or denied invoice can be cancelled.",
  "Not permitted: you need admin access, or a sub-admin grant covering payments and invoices.",
  "Payment proof is required before recording payment.",
  "Only an unpaid or denied invoice can be paid at the desk.",
  "Selected package not found.",
  "This member already has an open invoice for this package. Record the payment on that invoice.",
  // Package requests.
  "This package is for a different age group.",
  "Choose a package.",
  "You already asked for this package — the academy will confirm it.",
  "Not signed in",
  "Not authorized for this member",
  "This request can no longer be withdrawn.",
  "This request has already been handled.",
  "Choose the package to invoice.",
  // Edit Request and Update Status → Cancelled (20261124160000_package_request_lifecycle.sql).
  "This request can no longer be changed — the academy has already handled it.",
  "Only a request whose invoice is unpaid or declined can be cancelled.",
  "A request can no longer be withdrawn. Change its package, or ask the academy to cancel it.",
  // The reason picked for a cancel or denial (pick_cancel_reason).
  "That reason is no longer on the list. Pick another reason.",
  "Keep the reason to 80 characters.",
  "Keep the note to 500 characters.",
] as const;

/** The server's own wording when it is one of ours, else `fallback`. */
export function invoiceErrorMessage<F extends string | null>(error: unknown, fallback: F): string | F {
  if (error instanceof OfflineError) return error.message;
  const message =
    error && typeof error === "object" && "message" in error ? String((error as { message: unknown }).message) : "";
  // The longest match wins: some messages begin with a shorter one.
  const matches = (SERVER_INVOICE_MESSAGES as readonly string[]).filter((m) => message.includes(m));
  return matches.sort((a, b) => b.length - a.length)[0] ?? fallback;
}
