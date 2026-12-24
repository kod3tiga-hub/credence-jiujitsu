import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import {
  Search, ArrowUpDown, RefreshCw,
  Wallet, Crown, ShieldAlert, Hourglass,
} from "lucide-react";
import { StatBar } from "@/components/admin/StatBar";
import ReportHighlightCard from "@/components/admin/reports/ReportHighlightCard";
import RevenueBreakdownPanel from "@/components/admin/reports/revenue/RevenueBreakdownPanel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import type { ReportDateRange } from "@/types/report";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ComparisonPeriod, RegisterExportFn } from "../AdminReports";
import ExportButton from "@/components/shared/ExportButton";
import ReportDelta from "@/components/admin/reports/ReportDelta";
import ReportInsightsCard from "@/components/admin/reports/ReportInsightsCard";
import { ReportSection, ReportSectionNav } from "@/components/admin/reports/ReportSection";
import { revenueInsights } from "@/components/admin/reports/reportInsights";
import { PENDING_PAYMENTS_LINK, usePendingPayments } from "@/components/admin/reports/usePendingPayments";
import { downloadReport, reportFileName, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import { formatIDR } from "@/lib/format";
import { MEMBERS_REPORT_QUERY, fetchMembersReportData } from "@/components/admin/reports/members/membersReportData";
import { channelOf } from "@/components/admin/reports/members/acquisitionReport";
import { cn } from "@/lib/utils";
import PaymentLedgerTableView from "@/components/admin/reports/revenue/PaymentLedgerTableView";
import ReportCardTitle from "@/components/admin/reports/ReportCardTitle";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import {
  fetchPaymentLedger,
  REVENUE_DATA_QUERY,
  filterPaymentsInRange,
  applyLedgerFilters,
  EMPTY_PAYMENTS,
  EMPTY_PLANS,
  EMPTY_PROOF_EDITED_IDS,
} from "@/components/admin/reports/revenue/paymentLedgerData";
import {
  filterRevenuePayments,
  buildRevenueKpis,
  buildComparisonKpis,
  buildRevenueTrend,
  buildPackageRevenue,
  buildBestSellingPackage,
  buildPaymentMethodBreakdown,
  buildTransactionTypeBreakdown,
  buildAudienceBreakdown,
  buildDurationBreakdown,
  buildVisitPassBreakdown,
  VISIT_PASSES_LABEL,
  buildChannelBreakdown,
  buildSourceBreakdown,
  REVENUE_METHOD_FILTER_OPTIONS,
  REVENUE_SOURCE_FILTER_OPTIONS,
  REVENUE_TX_TYPE_FILTER_OPTIONS,
  buildRevenueInsights,
  sumRevenue,
  type RevenueTopFilters,
  type RevenueTrendGranularity,
} from "@/components/admin/reports/revenue/revenueReportSelectors";
import { paymentLedgerTable } from "@/components/admin/reports/revenue/revenueReportExport";
import { revenueFilterList, revenueSpanDays, revenueTabDocument } from "@/components/admin/reports/revenue/revenueTabDocument";
import { REPORT_FILE_SLUG } from "@/lib/reportTabs";

const RevenueChartsPanel = lazy(() => import("@/components/admin/reports/revenue/RevenueChartsPanel"));

const PREVIEW_LIMIT = 5;
const COLORS = ["hsl(138, 18%, 62%)", "hsl(210, 60%, 50%)", "hsl(45, 80%, 55%)", "hsl(340, 60%, 55%)"];

const METHOD_FILTER_OPTIONS = REVENUE_METHOD_FILTER_OPTIONS;
const TX_TYPE_FILTER_OPTIONS = REVENUE_TX_TYPE_FILTER_OPTIONS;
const SOURCE_FILTER_OPTIONS = REVENUE_SOURCE_FILTER_OPTIONS;

const FILTER_TRIGGER =
  cn(FORM_SELECT_TRIGGER_CLS, "h-9 min-w-[150px] text-xs");

const iconLabel = (Icon: React.FC<{ className?: string }>, text: string) => (
  <span className="inline-flex items-center gap-1.5">
    <Icon className="w-3 h-3 text-muted-foreground/40 shrink-0" />{text}
  </span>
);

interface Props {
  onRegisterExport: RegisterExportFn;
  dateRange: ReportDateRange;
  comparison: ComparisonPeriod | null;
}

export default function RevenueTab({ onRegisterExport, dateRange, comparison }: Props) {
  const navigate = useNavigate();
  const { from, to } = dateRange;

  // Top filters (affect every metric, chart, breakdown, and export)
  const [filterPackage, setFilterPackage] = useState("all");
  const [filterMethod, setFilterMethod]   = useState("all");
  const [filterTxType, setFilterTxType]   = useState("all");
  const [filterSource, setFilterSource]   = useState("all");
  // Ledger-local controls
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy]           = useState<"date" | "amount">("date");
  const [chartView, setChartView]     = useState<RevenueTrendGranularity>("monthly");

  // Reset top filters whenever the date range changes (matches Class/Coach tabs).
  useEffect(() => {
    setFilterPackage("all");
    setFilterMethod("all");
    setFilterTxType("all");
    setFilterSource("all");
  }, [from, to]);

  const exportRef = useRef<(fmt: ReportFileFormat) => Promise<void>>(async () => {});
  useEffect(() => { onRegisterExport((fmt) => exportRef.current(fmt)); }, [onRegisterExport]);

  const ledgerDataQuery = useQuery({ ...REVENUE_DATA_QUERY, queryFn: fetchPaymentLedger });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: baseData, isPending: loading, refetch: refetchBase, isFetching } = ledgerDataQuery;

  const payments = baseData?.payments ?? EMPTY_PAYMENTS;
  const plans = baseData?.plans ?? EMPTY_PLANS;
  const proofEditedPaymentIds = baseData?.proofEditedIds ?? EMPTY_PROOF_EDITED_IDS;
  const { pending } = usePendingPayments();
  const pendingTotal = useMemo(() => (pending ?? []).reduce((s, p) => s + p.amount, 0), [pending]);

  const topFilters = useMemo<RevenueTopFilters>(
    () => ({ packageId: filterPackage, method: filterMethod, transactionType: filterTxType, source: filterSource }),
    [filterPackage, filterMethod, filterTxType, filterSource],
  );
  const hasActiveFilters = filterPackage !== "all" || filterMethod !== "all" || filterTxType !== "all" || filterSource !== "all";

  const packageOptions = useMemo(
    () => [...plans].sort((a, b) => a.name.localeCompare(b.name)),
    [plans],
  );

  // Derived data (all frontend-derived for filter consistency)
  const topFilteredAll = useMemo(() => filterRevenuePayments(payments, topFilters), [payments, topFilters]);
  const paymentsInRange = useMemo(() => filterPaymentsInRange(topFilteredAll, from, to), [topFilteredAll, from, to]);

  const spanDays = useMemo(() => revenueSpanDays(from, to), [from, to]);

  const kpis = useMemo(() => buildRevenueKpis(paymentsInRange, spanDays), [paymentsInRange, spanDays]);
  const allTimeRevenue = useMemo(() => sumRevenue(topFilteredAll), [topFilteredAll]);
  const previousKpis = useMemo(() => buildComparisonKpis(topFilteredAll, comparison), [topFilteredAll, comparison]);

  const trend = useMemo(() => buildRevenueTrend(paymentsInRange, chartView, from, to), [paymentsInRange, chartView, from, to]);
  const packageRevenue = useMemo(() => buildPackageRevenue(paymentsInRange, plans), [paymentsInRange, plans]);
  const packageTotal = useMemo(() => packageRevenue.reduce((s, p) => s + p.value, 0), [packageRevenue]);

  const bestSellingPackage = useMemo(() => buildBestSellingPackage(packageRevenue, kpis.revenue), [packageRevenue, kpis.revenue]);
  const methodBreakdown = useMemo(() => buildPaymentMethodBreakdown(paymentsInRange, kpis.revenue), [paymentsInRange, kpis.revenue]);
  const sourceBreakdown = useMemo(() => buildSourceBreakdown(paymentsInRange, kpis.revenue), [paymentsInRange, kpis.revenue]);
  const transactionTypeBreakdown = useMemo(() => buildTransactionTypeBreakdown(paymentsInRange, kpis.revenue), [paymentsInRange, kpis.revenue]);
  const audienceBreakdown = useMemo(() => buildAudienceBreakdown(paymentsInRange, kpis.revenue), [paymentsInRange, kpis.revenue]);
  const durationBreakdown = useMemo(() => buildDurationBreakdown(paymentsInRange, kpis.revenue), [paymentsInRange, kpis.revenue]);
  // Each payer's "How did you hear about us?" answer, from the Members report's data (same cache key).
  const { data: membersData } = useQuery({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData });
  const visitPassBreakdown = useMemo(() => buildVisitPassBreakdown(paymentsInRange), [paymentsInRange]);
  const [visitPassesOpen, setVisitPassesOpen] = useState(false);
  const channelBreakdown = useMemo(() => {
    if (!membersData) return null;
    const channelByMember = new Map(membersData.members.map((m) => [m.id, channelOf(m.referral_source)]));
    return buildChannelBreakdown(paymentsInRange, kpis.revenue, channelByMember);
  }, [membersData, paymentsInRange, kpis.revenue]);
  const insights = useMemo(
    () => buildRevenueInsights(paymentsInRange, packageRevenue, methodBreakdown, proofEditedPaymentIds),
    [paymentsInRange, packageRevenue, methodBreakdown, proofEditedPaymentIds],
  );
  const insightLines = useMemo(
    () => revenueInsights({
      kpis,
      previous: previousKpis,
      packages: packageRevenue,
      pending,
      proofRiskCount: insights.proofRiskCount,
      compareLabel: comparison?.label,
    }),
    [kpis, previousKpis, packageRevenue, pending, insights.proofRiskCount, comparison?.label],
  );

  // Ledger preview (search + sort only; method/package/type are top-level)
  const filteredLedgerPayments = useMemo(
    () => applyLedgerFilters(paymentsInRange, { search: searchQuery, method: "all", sortBy }),
    [paymentsInRange, searchQuery, sortBy],
  );
  const previewLedgerPayments = useMemo(() => filteredLedgerPayments.slice(0, PREVIEW_LIMIT), [filteredLedgerPayments]);

  // Chart granularity options + auto-reset on range change
  const chartViewOptions = useMemo<RevenueTrendGranularity[]>(() => {
    if (!from || !to) return ["monthly"];
    if (spanDays <= 7) return ["daily"];
    if (spanDays <= 90) return ["daily", "weekly", "monthly"];
    if (spanDays <= 365) return ["weekly", "monthly"];
    return ["monthly"];
  }, [from, to, spanDays]);

  useEffect(() => {
    if (!from || !to) { setChartView("monthly"); return; }
    if (spanDays <= 90) setChartView("daily");
    else if (spanDays <= 365) setChartView("weekly");
    else setChartView("monthly");
  }, [from, to, spanDays]);

  // Carry active window + filters to the full ledger page
  const ledgerQuery = useMemo(() => {
    const params = new URLSearchParams();
    if (from && to) { params.set("reportRange", "custom"); params.set("reportFrom", from); params.set("reportTo", to); }
    if (filterPackage !== "all") params.set("packageId", filterPackage);
    if (filterMethod !== "all") params.set("method", filterMethod);
    if (filterTxType !== "all") params.set("transactionType", filterTxType);
    if (filterSource !== "all") params.set("source", filterSource);
    if (sortBy !== "date") params.set("sort", sortBy);
    if (searchQuery.trim()) params.set("search", searchQuery.trim());
    const s = params.toString();
    return s ? `?${s}` : "";
  }, [from, to, filterPackage, filterMethod, filterTxType, filterSource, sortBy, searchQuery]);
  // Opened by the card title.
  const openLedgerList = () => navigate(`/admin/reports/revenue/ledger${ledgerQuery}`);

  const period = { from, to };
  const activeFilters = () => revenueFilterList(topFilters, plans);

  exportRef.current = (fmt) =>
    downloadReport(
      revenueTabDocument({
        ledger: { payments, plans, proofEditedIds: proofEditedPaymentIds },
        pending,
        members: membersData ?? null,
        from,
        to,
        comparison,
        options: { ...topFilters, search: searchQuery, sortBy },
      }),
      fmt,
      reportFileName(REPORT_FILE_SLUG.revenue, period, fmt),
    );

  const exportLedger = (fmt: ReportFileFormat) =>
    downloadReport(
      {
        title: "Payment Ledger",
        period,
        filters: [
          ...activeFilters(),
          ...(searchQuery.trim() ? [{ label: "Search", value: searchQuery.trim() }] : []),
        ],
        tables: [paymentLedgerTable(filteredLedgerPayments, proofEditedPaymentIds)],
      },
      fmt,
      reportFileName("payment-ledger", period, fmt),
    );

  if (loading) {
    return (
      <div className="space-y-4 pt-4">
        <div className="flex gap-2">
          {([150, 150, 150] as const).map((w, i) => (
            <div key={i} className="h-9 rounded-xl bg-card animate-pulse" style={{ width: w }} />
          ))}
        </div>
        <div className="h-[120px] rounded-xl bg-card animate-pulse" />
        <div className="h-[76px] rounded-xl bg-card animate-pulse" />
        <div className="h-[76px] rounded-xl bg-card animate-pulse" />
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="h-64 rounded-xl bg-card animate-pulse" />
          <div className="h-64 rounded-xl bg-card animate-pulse" />
        </div>
        <div className="h-96 rounded-xl bg-card animate-pulse" />
        <AdminSlowLine />
      </div>
    );
  }

  // A failed read is the recovery box, never a period with no revenue.
  if (loadFailed(ledgerDataQuery)) {
    return (
      <div className="pt-4">
        <AdminLoadFailed title="Couldn't load the revenue figures" queries={[ledgerDataQuery]} safety={REPORT_LOAD_SAFETY} />
      </div>
    );
  }

  const proofRiskTone = insights.proofRiskCount <= 5 ? "warning" : "error";

  return (
    <div className="space-y-8 pt-2">
      <ReportSectionNav tab="revenue" sections={["summary", "highlights", "trends", "breakdown", "lists"]} />

      {/*  Top filters  */}
      <div data-help="reports-revenue-filters" className="flex items-center gap-2 overflow-x-auto">
        <Select value={filterSource} onValueChange={setFilterSource}>
          <SelectTrigger className={cn(FILTER_TRIGGER, filterSource !== "all" && "border-accent bg-accent/5")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SOURCE_FILTER_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filterPackage} onValueChange={setFilterPackage}>
          <SelectTrigger className={cn(FILTER_TRIGGER, "min-w-[180px]", filterPackage !== "all" && "border-accent bg-accent/5")}>
            <SelectValue placeholder="All packages" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All packages</SelectItem>
            {packageOptions.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filterMethod} onValueChange={setFilterMethod}>
          <SelectTrigger className={cn(FILTER_TRIGGER, filterMethod !== "all" && "border-accent bg-accent/5")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {METHOD_FILTER_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filterTxType} onValueChange={setFilterTxType}>
          <SelectTrigger className={cn(FILTER_TRIGGER, "min-w-[160px]", filterTxType !== "all" && "border-accent bg-accent/5")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TX_TYPE_FILTER_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => { setFilterPackage("all"); setFilterMethod("all"); setFilterTxType("all"); setFilterSource("all"); }}
            className="rounded-xl bg-card border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors whitespace-nowrap"
          >
            Clear
          </button>
        )}

        {hasActiveFilters && (
          <span className="text-xs text-muted-foreground/50 whitespace-nowrap">
            {paymentsInRange.length.toLocaleString("id-ID")} payments
          </span>
        )}
      </div>

      <ReportSection tab="revenue" id="summary">
        <div data-help="reports-revenue-insights-text">
          <ReportInsightsCard insights={insightLines} />
        </div>

        {/*  KPI row 1 - totals  */}
        <div data-help="reports-revenue-kpis">
        <StatBar stats={[
          {
            label: "PERIOD REVENUE",
            value: formatIDR(kpis.revenue),
            valueClass: "!text-xl",
            trend: <ReportDelta current={kpis.revenue} previous={previousKpis?.revenue} />,
          },
          { label: "ALL-TIME REVENUE", value: formatIDR(allTimeRevenue), valueClass: "!text-xl" },
          {
            label: "AVG TICKET",
            value: formatIDR(kpis.avgTicket),
            valueClass: "!text-xl",
            trend: <ReportDelta current={kpis.avgTicket} previous={previousKpis?.avgTicket} />,
          },
          {
            label: "TRANSACTIONS",
            value: kpis.transactions.toLocaleString("id-ID"),
            trend: <ReportDelta current={kpis.transactions} previous={previousKpis?.transactions} />,
          },
          {
            label: "REVENUE / DAY",
            value: formatIDR(kpis.revenuePerDay),
            valueClass: "!text-xl",
            trend: <ReportDelta current={kpis.revenuePerDay} previous={previousKpis?.revenuePerDay} />,
          },
        ]} />
        </div>
      </ReportSection>

      <ReportSection tab="revenue" id="highlights">
        <div data-help="reports-revenue-highlight">
        <ReportHighlightCard
          eyebrow="Best-Selling Package"
          title={bestSellingPackage?.name ?? ""}
          metric={bestSellingPackage?.sold.toLocaleString("id-ID") ?? "0"}
          metricLabel="Sold"
          badge="Revenue Report"
          description={bestSellingPackage
            ? `Generated ${formatIDR(bestSellingPackage.revenue)} · ${bestSellingPackage.sharePct.toFixed(1)}% of revenue · ${formatIDR(bestSellingPackage.avgTicket)} avg ticket`
            : undefined}
          onClick={bestSellingPackage && bestSellingPackage.id !== "__none" ? () => setFilterPackage(bestSellingPackage.id) : undefined}
          emptyTitle="No packages sold yet"
          emptyDescription="No completed package payments were found in the selected period."
        />
        </div>

        {/*  KPI row 2 - insights  */}
        <div data-help="reports-revenue-insights" data-help-private>
        <StatBar stats={[
          {
            label: iconLabel(Wallet, "TOP METHOD"),
            value: insights.topMethod?.label ?? "—",
            valueClass: "!text-base !shrink !min-w-0 truncate",
            sublabel: insights.topMethod ? `${insights.topMethod.sharePct.toFixed(0)}% share` : undefined,
          },
          {
            label: iconLabel(Crown, "HIGHEST PAYMENT"),
            value: insights.highestPayment ? formatIDR(insights.highestPayment.amount) : "—",
            valueClass: "!text-base !shrink !min-w-0 truncate",
            sublabel: insights.highestPayment?.member,
          },
          {
            label: iconLabel(ShieldAlert, "PROOF RISK"),
            value: insights.proofRiskCount.toLocaleString("id-ID"),
            tone: proofRiskTone,
            valueClass: "!text-base",
            sublabel: insights.proofRiskCount === 0 ? "all clear" : "missing / edited",
          },
          // Money a member has sent but no admin has checked - not in the revenue above yet.
          ...(pending
            ? [{
                label: iconLabel(Hourglass, "WAITING FOR VERIFICATION"),
                value: formatIDR(pendingTotal),
                tone: "warning" as const,
                valueClass: "!text-base",
                sublabel: `${pending.length} ${pending.length === 1 ? "payment" : "payments"}`,
                onClick: () => navigate(PENDING_PAYMENTS_LINK),
              }]
            : []),
        ]} />
        </div>
      </ReportSection>

      <ReportSection tab="revenue" id="trends">
        <Suspense fallback={<div className="h-96 rounded-xl bg-muted/30 animate-pulse" />}>
          <RevenueChartsPanel
            chartView={chartView}
            chartViewOptions={chartViewOptions}
            onChartViewChange={setChartView}
            trendData={trend}
            packageRevenueData={packageRevenue}
            packageTotal={packageTotal}
            colors={COLORS}
            formatIDR={formatIDR}
            onPackageClick={(pkg) => {
              if (pkg.id === "__none") return;
              setFilterPackage((prev) => (prev === pkg.id ? "all" : pkg.id));
            }}
            activePackageId={filterPackage !== "all" ? filterPackage : undefined}
          />
        </Suspense>
      </ReportSection>

      <ReportSection tab="revenue" id="breakdown">
        {/*  Breakdown panels  */}
        <div data-help="reports-revenue-breakdowns" className="grid lg:grid-cols-2 gap-6">
          <div data-help="reports-revenue-source" className="lg:col-span-2">
            <RevenueBreakdownPanel
              title="REVENUE BY SOURCE"
              items={sourceBreakdown}
              emptyText="No payment data for the selected period."
              formatIDR={formatIDR}
              countLabel="Sources"
              onItemClick={(item) => setFilterSource((prev) => (prev === item.key ? "all" : item.key))}
              activeKey={filterSource !== "all" ? filterSource : undefined}
            />
          </div>
          <RevenueBreakdownPanel
            title="PAYMENT METHOD BREAKDOWN"
            items={methodBreakdown}
            emptyText="No payment data for the selected period."
            formatIDR={formatIDR}
            countLabel="Methods"
            onItemClick={(item) => setFilterMethod((prev) => (prev === item.key ? "all" : item.key))}
            activeKey={filterMethod !== "all" ? filterMethod : undefined}
          />
          <RevenueBreakdownPanel
            title="TRANSACTION TYPE BREAKDOWN"
            items={transactionTypeBreakdown}
            emptyText="No transactions for the selected period."
            formatIDR={formatIDR}
            countLabel="Types"
            onItemClick={(item) => setFilterTxType((prev) => (prev === item.key ? "all" : item.key))}
            activeKey={filterTxType !== "all" ? filterTxType : undefined}
          />
        </div>

        {/*  Breakdown panels (audience / duration)  */}
        <div data-help="reports-revenue-segments" className="grid lg:grid-cols-2 gap-6">
          <RevenueBreakdownPanel
            title="REVENUE BY AUDIENCE"
            items={audienceBreakdown}
            emptyText="No audience data for the selected period."
            formatIDR={formatIDR}
            countLabel="Segments"
          />
          <RevenueBreakdownPanel
            title="REVENUE BY DURATION"
            items={durationBreakdown}
            emptyText="No duration data for the selected period."
            formatIDR={formatIDR}
            countLabel="Tiers"
            onItemClick={(item) => item.key === VISIT_PASSES_LABEL && setVisitPassesOpen((open) => !open)}
            activeKey={visitPassesOpen ? VISIT_PASSES_LABEL : undefined}
          />
          {visitPassesOpen && (
            <div className="lg:col-span-2">
              <RevenueBreakdownPanel
                title="VISIT PASSES BY PACKAGE"
                items={visitPassBreakdown}
                emptyText="No visit pass was paid in the selected period."
                formatIDR={formatIDR}
                countLabel="Packages"
              />
            </div>
          )}
          {channelBreakdown && (
            <div data-help="reports-revenue-channel">
              <RevenueBreakdownPanel
                title="REVENUE BY CHANNEL"
                items={channelBreakdown}
                emptyText="No payment data for the selected period."
                formatIDR={formatIDR}
                countLabel="Channels"
              />
            </div>
          )}
        </div>
      </ReportSection>

      <ReportSection tab="revenue" id="lists">
        {/*  Ledger preview  */}
        <div data-help="reports-ledger-preview" className="bg-card rounded-xl overflow-hidden">
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/[0.06]">
            <div className="min-w-0">
              <ReportCardTitle className="text-sm sm:text-base font-black tracking-wide text-accent" data-help="reports-ledger-more" onShowMore={openLedgerList}>PAYMENT LEDGER</ReportCardTitle>
              <p className="text-[11px] text-muted-foreground/60 mt-1 leading-snug">
                Confirmed membership payments and paid merch orders in the selected date range. Operational proof review lives in the payment ledger page.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Tooltip delayDuration={0}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    data-help="reports-ledger-refresh"
                    onClick={() => refetchBase()}
                    disabled={isFetching}
                    className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
                    aria-label="Refresh"
                  >
                    <RefreshCw className={cn("w-4 h-4 text-foreground", isFetching && "animate-spin")} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Refresh</TooltipContent>
              </Tooltip>
              <span data-help="reports-ledger-csv" className="inline-flex">
                <ExportButton
                  formats={REPORT_FILE_FORMATS}
                  ariaLabel="Download ledger"
                  onExport={exportLedger}
                  disabled={filteredLedgerPayments.length === 0}
                />
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 px-5 py-4">
            <div data-help="reports-ledger-search" className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Name, email, phone or order..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={cn(FORM_INPUT_CLS, "pl-9")}
              />
            </div>
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as "date" | "amount")}>
              <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-9 w-[200px] text-xs", sortBy !== "date" && "border-accent bg-accent/5")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="date">Date (Newest First)</SelectItem>
                <SelectItem value="amount">Amount (Highest First)</SelectItem>
              </SelectContent>
            </Select>

            <span className="text-xs text-muted-foreground/50 whitespace-nowrap">
              {filteredLedgerPayments.length.toLocaleString("id-ID")} payments
            </span>
            {sortBy === "amount" && (
              <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-lg border border-accent/30 text-accent bg-accent/10">
                <ArrowUpDown className="w-3 h-3" /> Sorted by amount
              </span>
            )}
          </div>

          <PaymentLedgerTableView
            rows={previewLedgerPayments}
            proofEditedIds={proofEditedPaymentIds}
            compact
          />
        </div>
      </ReportSection>
    </div>
  );
}
