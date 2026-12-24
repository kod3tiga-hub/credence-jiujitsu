import type { ReportDocument } from "@/lib/reportExport";
import { rangeDays } from "@/lib/reportPeriod";
import { revenueInsights } from "@/components/admin/reports/reportInsights";
import { channelOf } from "@/components/admin/reports/members/acquisitionReport";
import type { MembersData } from "@/components/admin/reports/members/membersReportData";
import {
  applyLedgerFilters,
  filterPaymentsInRange,
  type LedgerSortBy,
  type MembershipPlanLite,
  type PaymentLedger,
  type PendingPayment,
} from "./paymentLedgerData";
import {
  buildAudienceBreakdown,
  buildChannelBreakdown,
  buildComparisonKpis,
  buildDurationBreakdown,
  buildNeedsReviewPayments,
  buildPackageRevenue,
  buildPaymentMethodBreakdown,
  buildRevenueInsights,
  buildRevenueKpis,
  buildRevenueTrend,
  buildSourceBreakdown,
  buildVisitPassBreakdown,
  filterRevenuePayments,
  REVENUE_METHOD_FILTER_OPTIONS,
  REVENUE_SOURCE_FILTER_OPTIONS,
  REVENUE_TX_TYPE_FILTER_OPTIONS,
  sumRevenue,
  type RevenueTopFilters,
} from "./revenueReportSelectors";
import { buildRevenueReportDocument } from "./revenueReportExport";

/** What `fetchPaymentLedger()` returns: every payment (all time), the plans, the edited-proof ids. */
export type RevenueLedgerData = { payments: PaymentLedger[]; plans: MembershipPlanLite[]; proofEditedIds: Set<string> };

/** The Revenue tab's filters and ledger controls when it opens: what Ask's download uses. */
export type RevenueTabOptions = RevenueTopFilters & { search: string; sortBy: LedgerSortBy };

export const REVENUE_TAB_DEFAULTS: RevenueTabOptions = {
  packageId: "all",
  method: "all",
  transactionType: "all",
  source: "all",
  search: "",
  sortBy: "date",
};

/** Days the period covers (at least 1); 0 when it has no start or end. */
export const revenueSpanDays = (from: string | null, to: string | null) => (from && to ? Math.max(1, rangeDays(from, to)) : 0);

/** The top filters a Revenue report has narrowed to, for the file header (leaves out "All …"). */
export function revenueFilterList(o: RevenueTopFilters, plans: MembershipPlanLite[]) {
  const out: { label: string; value: string }[] = [];
  const label = (options: readonly { value: string; label: string }[], value: string) => options.find((x) => x.value === value)?.label ?? value;
  if (o.packageId !== "all") out.push({ label: "Package", value: plans.find((p) => p.id === o.packageId)?.name ?? o.packageId });
  if (o.method !== "all") out.push({ label: "Method", value: label(REVENUE_METHOD_FILTER_OPTIONS, o.method) });
  if (o.transactionType !== "all") out.push({ label: "Type", value: label(REVENUE_TX_TYPE_FILTER_OPTIONS, o.transactionType) });
  if (o.source && o.source !== "all") out.push({ label: "Source", value: label(REVENUE_SOURCE_FILTER_OPTIONS, o.source) });
  return out;
}

/**
 * Reports → Revenue's **Download** file: the tab's Download and Ask's "download laporan
 * pendapatan …" both build it here. `pending` is null for a viewer who may not see payments waiting
 * (`usePendingPayments`); `members` (the Members report data) adds the By Channel table once loaded.
 */
export function revenueTabDocument(input: {
  ledger: RevenueLedgerData;
  pending: PendingPayment[] | null;
  members: Pick<MembersData, "members"> | null;
  from: string | null;
  to: string | null;
  comparison: { from: string; to: string; label: string } | null;
  options?: RevenueTabOptions;
}): ReportDocument {
  const o = input.options ?? REVENUE_TAB_DEFAULTS;
  const { ledger, pending, from, to, comparison } = input;
  const topFilteredAll = filterRevenuePayments(ledger.payments, {
    packageId: o.packageId,
    method: o.method,
    transactionType: o.transactionType,
    source: o.source,
  });
  const inRange = filterPaymentsInRange(topFilteredAll, from, to);
  const spanDays = revenueSpanDays(from, to);
  const kpis = buildRevenueKpis(inRange, spanDays);
  const previous = buildComparisonKpis(topFilteredAll, comparison);
  const packageRevenue = buildPackageRevenue(inRange, ledger.plans);
  const methodBreakdown = buildPaymentMethodBreakdown(inRange, kpis.revenue);
  const channelBreakdown = input.members
    ? buildChannelBreakdown(inRange, kpis.revenue, new Map(input.members.members.map((m) => [m.id, channelOf(m.referral_source)])))
    : undefined;
  const proofRisk = buildRevenueInsights(inRange, packageRevenue, methodBreakdown, ledger.proofEditedIds).proofRiskCount;
  // A file is read, not hovered: long ranges go by month, short ones by day - whatever the chart shows.
  const fileGranularity = spanDays > 62 || !from || !to ? "monthly" : "daily";
  return buildRevenueReportDocument({
    period: { from, to },
    comparedWith: comparison,
    filters: revenueFilterList(o, ledger.plans),
    kpis,
    previous,
    allTimeRevenue: sumRevenue(topFilteredAll),
    pending,
    insights: revenueInsights({ kpis, previous, packages: packageRevenue, pending, proofRiskCount: proofRisk, compareLabel: comparison?.label }),
    trend: buildRevenueTrend(inRange, fileGranularity, from, to),
    trendLabel: fileGranularity === "monthly" ? "Month" : "Day",
    packageRevenue,
    sourceBreakdown: buildSourceBreakdown(inRange, kpis.revenue),
    methodBreakdown,
    audienceBreakdown: buildAudienceBreakdown(inRange, kpis.revenue),
    durationBreakdown: buildDurationBreakdown(inRange, kpis.revenue),
    visitPassBreakdown: buildVisitPassBreakdown(inRange),
    channelBreakdown,
    // Every payment to check, not only the first few.
    reviewPayments: buildNeedsReviewPayments(inRange, ledger.proofEditedIds, Number.MAX_SAFE_INTEGER),
    ledger: applyLedgerFilters(inRange, { search: o.search, method: "all", sortBy: o.sortBy }),
    proofEditedIds: ledger.proofEditedIds,
  });
}
