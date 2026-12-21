import { parseYmd, formatYmd, addDays } from "@/lib/format";
import { childOfMemberFilter, peopleOfMemberFilter } from "@/lib/memberFilter";
import { filterPaymentsInRange, getPaymentDateValue, type PaymentLedger, type PaymentSource, type MembershipPlanLite } from "./paymentLedgerData";
import { channelLabel, UNKNOWN_KEY } from "../members/acquisitionReport";
import type { RecordTarget } from "@/lib/recordLinks";

// Source

export const PAYMENT_SOURCE_LABELS: Record<PaymentSource, string> = {
  membership: "Memberships",
  merch: "Merch",
};

/** A membership payment unless the row says merch (`payment_history` rows carry no source). */
export const paymentSourceOf = (p: Pick<PaymentLedger, "source">): PaymentSource => p.source ?? "membership";

export const isMerchPayment = (p: Pick<PaymentLedger, "source">): boolean => paymentSourceOf(p) === "merch";

/**
 * What a ledger row opens: a merch sale its order (the row's id is the order's), any
 * other payment the member who paid; a payment with no account stays plain text.
 */
export const ledgerRecordTarget = (p: Pick<PaymentLedger, "id" | "source" | "user_id">): RecordTarget =>
  isMerchPayment(p) ? { type: "merch-order", id: p.id } : { type: "member", id: p.user_id };

// Transaction type

export type TransactionType = "standard" | "unknown_package" | "merch";

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  standard: "Standard",
  unknown_package: "Unknown Package",
  merch: "Merch Order",
};

export const METHOD_LABELS: Record<string, string> = {
  bank_transfer: "Bank Transfer",
  cash: "Cash",
  qris: "QRIS",
  other: "Other",
  unknown: "Unknown",
};

export const methodLabel = (method: string): string =>
  METHOD_LABELS[method] ?? method.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Mutually-exclusive transaction classification so breakdown buckets sum to the
 * period total. Precedence: merch order → unknown package → standard.
 */
export function resolveTransactionType(p: PaymentLedger): TransactionType {
  if (isMerchPayment(p)) return "merch";
  if (!p.plan_id) return "unknown_package";
  return "standard";
}

export const paymentMemberName = (p: PaymentLedger): string =>
  p.user?.full_name || p.user?.email || "Unknown";

/** The ledger's Package column: the package, or the merch order's number. */
export const paymentItemLabel = (p: PaymentLedger): string =>
  isMerchPayment(p) ? `Merch · ${p.order_number || "order"}` : p.plan?.name || "No package";

/** Normalises the free-text `target_audience` ("adult"/"adults"/"kids"/…) to a display bucket. */
export function resolveAudienceLabel(plan?: MembershipPlanLite | null): string {
  const a = (plan?.target_audience || "").toLowerCase();
  if (!a) return "Unknown";
  if (a.includes("kid") || a.includes("child")) return "Kids";
  if (a.includes("adult")) return "Adults";
  return "Unknown";
}

/** The one Revenue group for every visit pass (Daily Pass, Open Mat Pass, …; the Free Trial stays at Rp0). */
export const VISIT_PASSES_LABEL = "Visit passes";

/** A plan the Revenue report counts as a visit pass (`isVisitPass()` for a payment's plan; legacy daily-pass names included). */
export function isVisitPassPlan(plan?: MembershipPlanLite | null): boolean {
  if (!plan) return false;
  const type = (plan.plan_type || "").toLowerCase();
  const slug = (plan.slug || "").toLowerCase();
  return type === "visit_pass" || type.includes("daily") || type.includes("drop") || slug.includes("daily") || slug.includes("drop") || plan.duration_months === 0;
}

/** Buckets a plan by its commitment length (visit passes / N months / unknown). */
export function resolveDurationLabel(plan?: MembershipPlanLite | null): string {
  if (!plan) return "Unknown";
  if (isVisitPassPlan(plan)) return VISIT_PASSES_LABEL;
  const months = plan.duration_months;
  if (months == null) return "Unknown";
  if (months === 1) return "1 Month";
  return `${months} Months`;
}

// Top filters (package / method / transaction type)

export type RevenueTopFilters = {
  packageId: string;        // "all" | plan id
  method: string;           // "all" | payment_method value
  transactionType: string;  // "all" | TransactionType
  /** "all" | PaymentSource; missing = all (older links). */
  source?: string;
};

export const DEFAULT_REVENUE_FILTERS: RevenueTopFilters = {
  packageId: "all",
  method: "all",
  transactionType: "all",
  source: "all",
};

export const hasActiveRevenueFilters = (f: RevenueTopFilters): boolean =>
  f.packageId !== "all" || f.method !== "all" || f.transactionType !== "all" || (f.source ?? "all") !== "all";

/** The filter menus of the Revenue tab and the full Payment Ledger page. */
export const REVENUE_SOURCE_FILTER_OPTIONS = [
  { value: "all", label: "All Sources" },
  { value: "membership", label: PAYMENT_SOURCE_LABELS.membership },
  { value: "merch", label: PAYMENT_SOURCE_LABELS.merch },
];

export const REVENUE_METHOD_FILTER_OPTIONS = [
  { value: "all", label: "All Methods" },
  { value: "bank_transfer", label: METHOD_LABELS.bank_transfer },
  { value: "cash", label: METHOD_LABELS.cash },
  { value: "qris", label: METHOD_LABELS.qris },
  { value: "other", label: METHOD_LABELS.other },
  { value: "unknown", label: METHOD_LABELS.unknown },
];

export const REVENUE_TX_TYPE_FILTER_OPTIONS = [
  { value: "all", label: "All Types" },
  { value: "standard", label: TRANSACTION_TYPE_LABELS.standard },
  { value: "unknown_package", label: TRANSACTION_TYPE_LABELS.unknown_package },
  { value: "merch", label: TRANSACTION_TYPE_LABELS.merch },
];

/**
 * A payment counted for one person (`?member=`): for a child (`child:<member
 * id>`), the payments made for them (`beneficiary_member_id`); for an adult, the payments they made
 * (`user_id`) for themselves - one they made for a child counts for the child. An adult with their children keeps the payments of any of them.
 */
export const paymentForMember = (p: Pick<PaymentLedger, "user_id" | "beneficiary_member_id" | "beneficiary">, member: string) =>
  peopleOfMemberFilter(member).some((one) => {
    const child = childOfMemberFilter(one);
    return child ? p.beneficiary_member_id === child : p.user_id === one && p.beneficiary?.member_type !== "child";
  });

/** Date-agnostic - apply the top filters to any payment array (current or prior period). */
export function filterRevenuePayments(
  payments: PaymentLedger[],
  { packageId, method, transactionType, source = "all" }: RevenueTopFilters,
): PaymentLedger[] {
  return payments.filter((p) => {
    if (source !== "all" && paymentSourceOf(p) !== source) return false;
    if (packageId !== "all" && p.plan_id !== packageId) return false;
    if (method !== "all" && (p.payment_method || "unknown") !== method) return false;
    if (transactionType !== "all" && resolveTransactionType(p) !== transactionType) return false;
    return true;
  });
}

// KPIs

export const sumRevenue = (payments: PaymentLedger[]): number =>
  payments.reduce((s, p) => s + (p.amount || 0), 0);

/**
 * The money taken in a period from one source ("all" | PaymentSource), every other filter open: the
 * Payment Ledger's total at `?reportRange=…&source=…`, the Revenue tab's REVENUE, and Ask's
 * "revenue" Quick answer.
 */
export const revenueInPeriod = (payments: PaymentLedger[], range: { from: string | null; to: string | null }, source = "all"): number =>
  sumRevenue(filterRevenuePayments(filterPaymentsInRange(payments, range.from, range.to), { ...DEFAULT_REVENUE_FILTERS, source }));

export type RevenueKpis = {
  revenue: number;
  transactions: number;
  avgTicket: number;
  revenuePerDay: number;
};

export function buildRevenueKpis(paymentsInRange: PaymentLedger[], spanDays: number): RevenueKpis {
  const revenue = sumRevenue(paymentsInRange);
  const transactions = paymentsInRange.length;
  return {
    revenue,
    transactions,
    avgTicket: transactions > 0 ? revenue / transactions : 0,
    revenuePerDay: spanDays > 0 ? revenue / spanDays : 0,
  };
}

// Comparison period

/**
 * The same KPIs over the comparison period (see `comparisonPeriod()` in `src/lib/reportPeriod.ts`).
 * `allFiltered` is the full (all-dates) payment set with the top filters already applied, so the
 * comparison is like-for-like.
 */
export function buildComparisonKpis(
  allFiltered: PaymentLedger[],
  period: { from: string; to: string } | null,
): RevenueKpis | null {
  if (!period) return null;
  const prevPayments = allFiltered.filter((p) => {
    const d = getPaymentDateValue(p);
    return d != null && d >= period.from && d <= period.to;
  });
  const days = Math.max(1, Math.round((parseYmd(period.to).getTime() - parseYmd(period.from).getTime()) / 86_400_000) + 1);
  return buildRevenueKpis(prevPayments, days);
}

// Revenue trend

export type RevenueTrendGranularity = "daily" | "weekly" | "monthly";
export type RevenueTrendPoint = { name: string; revenue: number };

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Monday of the week a "YYYY-MM-DD" day falls in. */
const mondayOf = (ymd: string) => {
  const d = parseYmd(ymd);
  const iso = d.getDay() === 0 ? 7 : d.getDay();
  return formatYmd(addDays(d, -(iso - 1)));
};

const trendBucket = (ymd: string, granularity: RevenueTrendGranularity) => {
  if (granularity === "daily") return ymd;
  if (granularity === "weekly") return mondayOf(ymd);
  return `${ymd.slice(0, 7)}-01`;
};

const trendLabel = (bucket: string, granularity: RevenueTrendGranularity) => {
  const [y, m, d] = bucket.split("-").map(Number);
  if (granularity === "daily") return `${d} ${SHORT_MONTHS[m - 1]}`;
  if (granularity === "weekly") return `Week of ${d} ${SHORT_MONTHS[m - 1]}`;
  return `${SHORT_MONTHS[m - 1]} ${y}`;
};

/**
 * Revenue per day / week (Monday) / month across the WHOLE range, empty buckets included as 0,
 * so a quiet week shows as a gap rather than disappearing from the chart. Days are Jakarta days.
 * Without a range, the buckets run from the first to the last payment.
 */
export function buildRevenueTrend(
  paymentsInRange: PaymentLedger[],
  granularity: RevenueTrendGranularity,
  from?: string | null,
  to?: string | null,
): RevenueTrendPoint[] {
  const totals = new Map<string, number>();
  let first: string | null = null;
  let last: string | null = null;
  for (const p of paymentsInRange) {
    const day = getPaymentDateValue(p);
    if (!day) continue;
    if (!first || day < first) first = day;
    if (!last || day > last) last = day;
    const key = trendBucket(day, granularity);
    totals.set(key, (totals.get(key) || 0) + (p.amount || 0));
  }
  const start = from || first;
  const end = to || last;
  if (!start || !end || start > end) return [];

  const points: RevenueTrendPoint[] = [];
  let cursor = trendBucket(start, granularity);
  const endBucket = trendBucket(end, granularity);
  // Guard against a runaway loop on a huge daily range.
  for (let i = 0; cursor <= endBucket && i < 1000; i++) {
    points.push({ name: trendLabel(cursor, granularity), revenue: totals.get(cursor) || 0 });
    if (granularity === "daily") cursor = formatYmd(addDays(parseYmd(cursor), 1));
    else if (granularity === "weekly") cursor = formatYmd(addDays(parseYmd(cursor), 7));
    else {
      const [y, m] = cursor.split("-").map(Number);
      cursor = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
    }
  }
  return points;
}

// Package revenue

export type PackageRevenuePoint = {
  id: string;
  name: string;
  value: number;
  count: number;
  avgTicket: number;
};

/** Sorted by revenue desc, zero-value packages excluded. Membership payments only - a merch order has no package. */
export function buildPackageRevenue(
  paymentsInRange: PaymentLedger[],
  plans: MembershipPlanLite[],
): PackageRevenuePoint[] {
  const nameById = new Map(plans.map((p) => [p.id, p.name]));
  const byPlan = new Map<string, { name: string; value: number; count: number }>();
  for (const p of paymentsInRange) {
    if (isMerchPayment(p)) continue;
    const id = p.plan_id || "__none";
    const name = p.plan?.name || nameById.get(p.plan_id || "") || "No package";
    const cur = byPlan.get(id) || { name, value: 0, count: 0 };
    cur.value += p.amount || 0;
    cur.count += 1;
    byPlan.set(id, cur);
  }
  return [...byPlan.entries()]
    .map(([id, d]) => ({ id, name: d.name, value: d.value, count: d.count, avgTicket: d.count > 0 ? d.value / d.count : 0 }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);
}

export type BestSellingPackage = {
  id: string;
  name: string;
  sold: number;
  revenue: number;
  sharePct: number;
  avgTicket: number;
};

export function buildBestSellingPackage(
  packageRevenue: PackageRevenuePoint[],
  totalRevenue: number,
): BestSellingPackage | null {
  if (packageRevenue.length === 0) return null;
  const top = [...packageRevenue].sort((a, b) => b.count - a.count || b.value - a.value)[0];
  return {
    id: top.id,
    name: top.name,
    sold: top.count,
    revenue: top.value,
    sharePct: totalRevenue > 0 ? (top.value / totalRevenue) * 100 : 0,
    avgTicket: top.avgTicket,
  };
}

// Generic breakdowns (method / transaction type)

export type BreakdownItem = {
  key: string;
  label: string;
  count: number;
  revenue: number;
  sharePct: number;
};

/** Shared grouping engine - `classify` maps a payment to a bucket key + display label. */
function buildBreakdown(
  paymentsInRange: PaymentLedger[],
  totalRevenue: number,
  classify: (p: PaymentLedger) => { key: string; label: string },
): BreakdownItem[] {
  const map = new Map<string, { label: string; count: number; revenue: number }>();
  for (const p of paymentsInRange) {
    const { key, label } = classify(p);
    const cur = map.get(key) || { label, count: 0, revenue: 0 };
    cur.count += 1;
    cur.revenue += p.amount || 0;
    map.set(key, cur);
  }
  return [...map.entries()]
    .map(([key, d]) => ({
      key,
      label: d.label,
      count: d.count,
      revenue: d.revenue,
      sharePct: totalRevenue > 0 ? (d.revenue / totalRevenue) * 100 : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

export const buildPaymentMethodBreakdown = (paymentsInRange: PaymentLedger[], totalRevenue: number): BreakdownItem[] =>
  buildBreakdown(paymentsInRange, totalRevenue, (p) => {
    const m = p.payment_method || "unknown";
    return { key: m, label: methodLabel(m) };
  });

export const buildTransactionTypeBreakdown = (paymentsInRange: PaymentLedger[], totalRevenue: number): BreakdownItem[] =>
  buildBreakdown(paymentsInRange, totalRevenue, (p) => {
    const t = resolveTransactionType(p);
    return { key: t, label: TRANSACTION_TYPE_LABELS[t] };
  });

/** Memberships vs Merch: where the money came from. */
export const buildSourceBreakdown = (paymentsInRange: PaymentLedger[], totalRevenue: number): BreakdownItem[] =>
  buildBreakdown(paymentsInRange, totalRevenue, (p) => {
    const s = paymentSourceOf(p);
    return { key: s, label: PAYMENT_SOURCE_LABELS[s] };
  });

// A merch order has no package, so it is its own "Merch" bucket - never "Unknown".
export const buildAudienceBreakdown = (paymentsInRange: PaymentLedger[], totalRevenue: number): BreakdownItem[] =>
  buildBreakdown(paymentsInRange, totalRevenue, (p) => {
    const l = isMerchPayment(p) ? PAYMENT_SOURCE_LABELS.merch : resolveAudienceLabel(p.plan);
    return { key: l, label: l };
  });

export const buildDurationBreakdown = (paymentsInRange: PaymentLedger[], totalRevenue: number): BreakdownItem[] =>
  buildBreakdown(paymentsInRange, totalRevenue, (p) => {
    const l = isMerchPayment(p) ? PAYMENT_SOURCE_LABELS.merch : resolveDurationLabel(p.plan);
    return { key: l, label: l };
  });

/**
 * The visit-pass group opened: each visit package on its own - Open Mat Pass, Daily Pass, … - with
 * its share of the visit-pass revenue (not of the whole period).
 */
export function buildVisitPassBreakdown(paymentsInRange: PaymentLedger[]): BreakdownItem[] {
  const passes = paymentsInRange.filter((p) => !isMerchPayment(p) && isVisitPassPlan(p.plan));
  const total = passes.reduce((sum, p) => sum + (p.amount || 0), 0);
  return buildBreakdown(passes, total, (p) => ({ key: p.plan_id || "__none", label: p.plan?.name || "No package" }));
}

/**
 * Revenue by "How did you hear about us?" channel. `channelByMember` maps a member key (adult user
 * id, child member id - as fetchMembersReportData keys them) to its channel; a child's payment
 * counts for the child's channel, not the guardian's. Unknown payers fall under "Not answered".
 */
export const buildChannelBreakdown = (
  paymentsInRange: PaymentLedger[],
  totalRevenue: number,
  channelByMember: ReadonlyMap<string, string>,
): BreakdownItem[] =>
  buildBreakdown(paymentsInRange, totalRevenue, (p) => {
    const channel = (p.beneficiary_member_id && channelByMember.get(p.beneficiary_member_id))
      || (p.user_id && channelByMember.get(p.user_id))
      || UNKNOWN_KEY;
    return { key: channel, label: channelLabel(channel) };
  });

// Transaction lists

export function buildHighValuePayments(paymentsInRange: PaymentLedger[], limit = 8): PaymentLedger[] {
  return [...paymentsInRange].sort((a, b) => (b.amount || 0) - (a.amount || 0)).slice(0, limit);
}

/** A membership payment with no proof, or one edited after upload (merch proofs are checked in the order inbox). */
const hasProofRisk = (p: PaymentLedger, proofEditedIds: Set<string>) =>
  !isMerchPayment(p) && (!p.payment_proof_url || proofEditedIds.has(p.id));

export function buildNeedsReviewPayments(
  paymentsInRange: PaymentLedger[],
  proofEditedIds: Set<string>,
  limit = 8,
): PaymentLedger[] {
  return [...paymentsInRange]
    .filter((p) => hasProofRisk(p, proofEditedIds))
    .sort((a, b) => new Date(b.paid_at || b.created_at).getTime() - new Date(a.paid_at || a.created_at).getTime())
    .slice(0, limit);
}

// Ledger stats

export type LedgerStats = {
  total: number;
  completed: number;
  withProof: number;
  proofCoveragePct: number | null;
};

export function buildLedgerStats(payments: PaymentLedger[]): LedgerStats {
  const total = payments.length;
  const completed = payments.filter((p) => p.status === "completed").length;
  const withProof = payments.filter((p) => Boolean(p.payment_proof_url)).length;
  return { total, completed, withProof, proofCoveragePct: total > 0 ? (withProof / total) * 100 : null };
}

// Insights (second StatBar)

export type RevenueInsights = {
  topPackage: { name: string; revenue: number } | null;
  topMethod: { label: string; sharePct: number } | null;
  highestPayment: { amount: number; member: string; pkg: string } | null;
  proofRiskCount: number;
};

export function buildRevenueInsights(
  paymentsInRange: PaymentLedger[],
  packageRevenue: PackageRevenuePoint[],
  methodBreakdown: BreakdownItem[],
  proofEditedIds: Set<string>,
): RevenueInsights {
  const topPackage = packageRevenue[0]
    ? { name: packageRevenue[0].name, revenue: packageRevenue[0].value }
    : null;
  const topMethod = methodBreakdown[0]
    ? { label: methodBreakdown[0].label, sharePct: methodBreakdown[0].sharePct }
    : null;

  let highest: PaymentLedger | null = null;
  for (const p of paymentsInRange) {
    if (!highest || (p.amount || 0) > (highest.amount || 0)) highest = p;
  }
  const highestPayment = highest
    ? {
        amount: highest.amount || 0,
        member: paymentMemberName(highest),
        pkg: paymentItemLabel(highest),
      }
    : null;

  const proofRiskCount = paymentsInRange.filter((p) => hasProofRisk(p, proofEditedIds)).length;

  return {
    topPackage,
    topMethod,
    highestPayment,
    proofRiskCount,
  };
}
