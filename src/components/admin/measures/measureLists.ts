import { formatIDR, formatDate } from "@/lib/format";
import { formatReportDate, formatReportPeriod } from "@/lib/reportExport";
import { invoiceStatusMeta } from "@/lib/invoiceStatus";
import { MEASURES, type MeasureContext, type MeasureKey, type SourceQuery } from "@/components/admin/measures/measures";
import { fetchPendingPayments, type PendingPayment } from "@/components/admin/reports/revenue/paymentLedgerData";
import type { PaymentInvoice } from "@/services/memberships/invoiceService";
import {
  INCOMPLETE_REGISTRATION_ROWS_KEY,
  fetchIncompleteRegistrationRows,
  type IncompleteRegistrationRow,
} from "@/services/registration/incompleteRegistrations";
import type { FollowUpRow } from "@/components/admin/reports/members/memberFollowUp";
import { rangeDays } from "@/lib/reportPeriod";
import type { RecordTarget } from "@/lib/recordLinks";

/**
 * **List cards**: the first rows of a measure's page list - the same
 * rows in the same order, from the page's own query - with columns fixed per measure, the page's own empty wording, and the title opening the full list (the Reports preview
 * pattern). A measure without an entry here has no List show.
 */

/** How many rows a list card shows (the Reports preview). */
export const LIST_CARD_ROWS = 5;

export interface ListColumn<Row> {
  label: string;
  cell: (row: Row) => string;
  /** Numbers and money read right-aligned. */
  align?: "right";
}

export interface MeasureList<D = unknown, Row = unknown> {
  /** The page's own query (same cache key as the page). */
  source: (ctx: MeasureContext) => SourceQuery<D>;
  /** Every row the page lists for this period and filter, in the page's order. */
  rows: (data: D, ctx: MeasureContext) => Row[];
  rowKey: (row: Row) => string;
  /** The record a row opens, as on its page; the row is then a real link. */
  target?: (row: Row) => RecordTarget | null;
  columns: ListColumn<Row>[];
  /** The table's minimum width for its columns, written out for Tailwind. */
  minWidthClass: string;
  /** The page's own words when nothing is listed. */
  empty: (ctx: MeasureContext) => string;
}

/** A list over the measure's own records (same source, same rule, same order as its page). */
function fromRecords<Row>(key: MeasureKey, list: Omit<MeasureList<unknown, Row>, "source" | "rows">): MeasureList<unknown, Row> {
  const measure = MEASURES[key];
  if (measure.kind !== "records") throw new Error(`${key} counts no records`);
  return { source: (ctx) => measure.source(ctx), rows: (data, ctx) => measure.records(data, ctx) as Row[], ...list };
}

type EndingRow = { id: string; name: string; endDate: string; daysLeft: number; statusLabel: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const MEASURE_LISTS: Partial<Record<MeasureKey, MeasureList<any, any>>> = {
  // Reports → Expiring Soon: by end date, soonest first (`buildEndingRows`).
  packages_ending: fromRecords<EndingRow>("packages_ending", {
    rowKey: (r) => r.id,
    // A child row carries its members.id, which Member Detail opens like an account id.
    target: (r) => ({ type: "member", id: r.id }),
    columns: [
      { label: "Member", cell: (r) => r.name },
      { label: "Ends", cell: (r) => formatReportDate(r.endDate) },
      { label: "Days left", cell: (r) => String(r.daysLeft), align: "right" },
      { label: "Status", cell: (r) => r.statusLabel },
    ],
    minWidthClass: "min-w-[420px]",
    empty: (ctx) => `No memberships end ${ctx.period ? `between ${formatReportPeriod(ctx.period)}` : "in this period"}.`,
  }),
  // Payments → Invoices → Unpaid: newest first (`fetchAdminInvoices`).
  unpaid_invoices: fromRecords<PaymentInvoice>("unpaid_invoices", {
    rowKey: (i) => i.id,
    target: (i) => ({ type: "invoice", id: i.id }),
    columns: [
      { label: "Member", cell: (i) => i.childName || i.memberName },
      { label: "Invoice", cell: (i) => i.invoiceNumber },
      { label: "Amount", cell: (i) => formatIDR(i.amount), align: "right" },
      { label: "Status", cell: (i) => invoiceStatusMeta(i.status).label },
    ],
    minWidthClass: "min-w-[440px]",
    empty: () => "Every invoice is paid or waiting for verification.",
  }),
  // Reports → Overview → Not training lately: longest without a check-in first (`notTrainingLately`).
  members_inactive: fromRecords<FollowUpRow>("members_inactive", {
    rowKey: (r) => r.id,
    target: (r) => ({ type: "member", id: r.id }),
    columns: [
      { label: "Member", cell: (r) => r.name },
      { label: "Last check-in", cell: (r) => (r.date ? formatReportDate(r.date) : "Never") },
      { label: "Days", cell: (r) => String(r.days ?? "—"), align: "right" },
    ],
    minWidthClass: "min-w-[360px]",
    empty: (ctx) => `Every active member has trained in the last ${ctx.period ? rangeDays(ctx.period.from, ctx.period.to) : 30} days.`,
  }),
  // Payments → Waiting for verification: oldest first (`fetchPendingPayments`, the Overview's Payments to verify).
  payments_waiting: {
    source: () => ({ queryKey: ["admin", "pending-payments"], queryFn: fetchPendingPayments, staleTime: 60_000 }),
    rows: (rows: PendingPayment[]) => rows,
    rowKey: (p: PendingPayment) => p.id,
    // A payment waiting for verification has no page of its own: the member's Payments tab lists it.
    target: (p: PendingPayment) => ({ type: "member", id: p.user_id, tab: "payments" }),
    columns: [
      { label: "Member", cell: (p: PendingPayment) => p.member },
      { label: "Package", cell: (p: PendingPayment) => p.planName ?? "—" },
      { label: "Amount", cell: (p: PendingPayment) => formatIDR(p.amount), align: "right" },
      { label: "Sent", cell: (p: PendingPayment) => (p.submittedAt ? formatDate(p.submittedAt) : "—") },
    ],
    minWidthClass: "min-w-[440px]",
    empty: () => "No payments are waiting for verification.",
  },
  // Members → Registration incomplete: newest first, staff and coaches left out.
  unfinished_registrations: {
    source: () => ({ queryKey: INCOMPLETE_REGISTRATION_ROWS_KEY, queryFn: fetchIncompleteRegistrationRows, staleTime: 0 }),
    rows: (rows: IncompleteRegistrationRow[]) => rows,
    rowKey: (r: IncompleteRegistrationRow) => r.userId,
    target: (r: IncompleteRegistrationRow) => ({ type: "member", id: r.userId }),
    columns: [
      { label: "Name", cell: (r: IncompleteRegistrationRow) => r.name },
      { label: "Email", cell: (r: IncompleteRegistrationRow) => r.email ?? "—" },
      { label: "Started", cell: (r: IncompleteRegistrationRow) => formatDate(r.createdAt) },
    ],
    minWidthClass: "min-w-[420px]",
    empty: () => "No unfinished registrations.",
  },
};

export const measureList = (key: string): MeasureList | null => MEASURE_LISTS[key as MeasureKey] ?? null;
