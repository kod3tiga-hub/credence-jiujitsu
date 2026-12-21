import type { ReportColumn, ReportDocument, ReportKpi, ReportPeriod, ReportTable } from "@/lib/reportExport";
import type { PaymentLedger, PendingPayment } from "./paymentLedgerData";
import {
  isMerchPayment,
  methodLabel,
  paymentItemLabel,
  paymentMemberName,
  paymentSourceOf,
  PAYMENT_SOURCE_LABELS,
  resolveTransactionType,
  TRANSACTION_TYPE_LABELS,
  type BreakdownItem,
  type PackageRevenuePoint,
  type RevenueKpis,
  type RevenueTrendPoint,
} from "./revenueReportSelectors";

// Tables

const LEDGER_COLUMNS: ReportColumn[] = [
  { key: "paidAt", label: "Paid at (WIB)", type: "datetime" },
  { key: "member", label: "Member" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone", type: "phone" },
  { key: "source", label: "Source" },
  { key: "package", label: "Package" },
  { key: "type", label: "Type" },
  { key: "method", label: "Method" },
  { key: "amount", label: "Amount", type: "idr", total: "sum" },
  { key: "proof", label: "Proof" },
];

const proofLabel = (p: PaymentLedger, proofEditedIds: Set<string>) =>
  isMerchPayment(p) ? "—" : !p.payment_proof_url ? "Missing" : proofEditedIds.has(p.id) ? "Edited" : "Attached";

/** Every confirmed payment, one row each - the Revenue tab, the ledger page and the Overview share it. */
export const paymentLedgerTable = (
  payments: PaymentLedger[],
  proofEditedIds: Set<string>,
  title = "Payment Ledger",
): ReportTable => ({
  title,
  note: "completed payments",
  columns: LEDGER_COLUMNS,
  rows: payments.map((p) => ({
    paidAt: p.paid_at || p.created_at,
    member: paymentMemberName(p),
    email: p.user?.email || "",
    phone: p.user?.phone || "",
    source: PAYMENT_SOURCE_LABELS[paymentSourceOf(p)],
    package: paymentItemLabel(p),
    type: TRANSACTION_TYPE_LABELS[resolveTransactionType(p)],
    method: methodLabel(p.payment_method || "unknown"),
    amount: p.amount,
    proof: proofLabel(p, proofEditedIds),
  })),
});

export const pendingPaymentsTable = (rows: PendingPayment[]): ReportTable => ({
  title: "Waiting for Verification",
  note: "submitted by members, not yet approved or declined — not counted as revenue",
  emptyText: "No payments are waiting for verification.",
  columns: [
    { key: "submittedAt", label: "Submitted (WIB)", type: "datetime" },
    { key: "member", label: "Member" },
    { key: "phone", label: "Phone", type: "phone" },
    { key: "planName", label: "Package" },
    { key: "amount", label: "Amount", type: "idr", total: "sum" },
    { key: "proof", label: "Proof" },
  ],
  rows: rows.map((r) => ({ ...r, proof: r.hasProof ? "Attached" : "Missing" })),
});

const breakdownTable = (title: string, firstLabel: string, items: BreakdownItem[]): ReportTable => ({
  title,
  columns: [
    { key: "label", label: firstLabel },
    { key: "count", label: "Payments", type: "int", total: "sum" },
    { key: "revenue", label: "Revenue", type: "idr", total: "sum" },
    { key: "sharePct", label: "Share of revenue", type: "pct" },
  ],
  rows: items,
});

export const packageRevenueTable = (items: PackageRevenuePoint[], totalRevenue: number): ReportTable => ({
  title: "By Package",
  columns: [
    { key: "name", label: "Package" },
    { key: "count", label: "Sold", type: "int", total: "sum" },
    { key: "value", label: "Revenue", type: "idr", total: "sum" },
    { key: "avgTicket", label: "Average payment", type: "idr" },
    { key: "share", label: "Share of revenue", type: "pct" },
  ],
  rows: items.map((p) => ({ ...p, share: totalRevenue > 0 ? (p.value / totalRevenue) * 100 : 0 })),
});

export const revenueTrendTable = (trend: RevenueTrendPoint[], granularityLabel: string): ReportTable => ({
  title: `Revenue by ${granularityLabel}`,
  columns: [
    { key: "name", label: granularityLabel },
    { key: "revenue", label: "Revenue", type: "idr", total: "sum" },
  ],
  rows: trend,
});

export function revenueKpiList(input: {
  kpis: RevenueKpis;
  previous: RevenueKpis | null;
  allTimeRevenue: number;
  pending: PendingPayment[] | null;
}): ReportKpi[] {
  const { kpis, previous, allTimeRevenue, pending } = input;
  const list: ReportKpi[] = [
    { label: "Revenue", value: kpis.revenue, type: "idr", previous: previous?.revenue },
    { label: "Payments", value: kpis.transactions, type: "int", previous: previous?.transactions },
    { label: "Average payment", value: kpis.avgTicket, type: "idr", previous: previous?.avgTicket },
    { label: "Revenue per day", value: kpis.revenuePerDay, type: "idr", previous: previous?.revenuePerDay },
    { label: "All-time revenue", value: allTimeRevenue, type: "idr" },
  ];
  if (pending) {
    list.push({
      label: "Waiting for verification",
      value: pending.reduce((s, p) => s + p.amount, 0),
      type: "idr",
      hint: `${pending.length} ${pending.length === 1 ? "payment" : "payments"}`,
    });
  }
  return list;
}

export type RevenueExportInput = {
  period: ReportPeriod;
  comparedWith: ReportPeriod | null;
  filters: { label: string; value: string }[];
  kpis: RevenueKpis;
  previous: RevenueKpis | null;
  allTimeRevenue: number;
  pending: PendingPayment[] | null;
  insights: string[];
  trend: RevenueTrendPoint[];
  trendLabel: string;
  packageRevenue: PackageRevenuePoint[];
  /** Memberships vs Merch. */
  sourceBreakdown?: BreakdownItem[];
  methodBreakdown: BreakdownItem[];
  audienceBreakdown: BreakdownItem[];
  durationBreakdown: BreakdownItem[];
  /** Each visit package on its own; empty when no visit pass was paid in the period. */
  visitPassBreakdown?: BreakdownItem[];
  /** Revenue by "How did you hear about us?" channel; omitted when member data is unavailable. */
  channelBreakdown?: BreakdownItem[];
  reviewPayments: PaymentLedger[];
  ledger: PaymentLedger[];
  proofEditedIds: Set<string>;
};

export function buildRevenueReportDocument(input: RevenueExportInput): ReportDocument {
  const tables: ReportTable[] = [
    ...(input.sourceBreakdown ? [breakdownTable("By Source", "Source", input.sourceBreakdown)] : []),
    packageRevenueTable(input.packageRevenue, input.kpis.revenue),
    breakdownTable("By Payment Method", "Method", input.methodBreakdown),
    breakdownTable("By Audience", "Audience", input.audienceBreakdown),
    breakdownTable("By Duration", "Duration", input.durationBreakdown),
    ...(input.visitPassBreakdown?.length ? [breakdownTable("Visit passes by package", "Package", input.visitPassBreakdown)] : []),
    ...(input.channelBreakdown ? [breakdownTable("By Channel", "How they found us", input.channelBreakdown)] : []),
    revenueTrendTable(input.trend, input.trendLabel),
  ];
  if (input.pending) tables.push(pendingPaymentsTable(input.pending));
  tables.push(
    { ...paymentLedgerTable(input.reviewPayments, input.proofEditedIds, "Proof to Check"), note: "completed payments with a missing or edited proof", emptyText: "Every payment has its original proof." },
    paymentLedgerTable(input.ledger, input.proofEditedIds),
  );
  return {
    title: "Revenue Report",
    period: input.period,
    comparedWith: input.comparedWith,
    filters: input.filters,
    kpis: revenueKpiList(input),
    insights: input.insights,
    tables,
  };
}
