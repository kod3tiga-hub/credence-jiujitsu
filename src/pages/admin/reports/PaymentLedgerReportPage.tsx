import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { ArrowLeft, ArrowUpDown, RefreshCw, Search } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ReportDateRangeFilter } from "@/components/admin/reports/ReportDateRangeFilter";
import ExportButton from "@/components/shared/ExportButton";
import DataPaginationControls from "@/components/shared/DataPaginationControls";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { formatIDR } from "@/lib/format";
import { downloadReport, reportFileName, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import { useReportDateRange } from "@/hooks/useReportDateRange";
import PaymentLedgerTableView from "@/components/admin/reports/revenue/PaymentLedgerTableView";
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
  paymentForMember,
  sumRevenue,
  REVENUE_METHOD_FILTER_OPTIONS,
  REVENUE_SOURCE_FILTER_OPTIONS,
  REVENUE_TX_TYPE_FILTER_OPTIONS,
} from "@/components/admin/reports/revenue/revenueReportSelectors";
import { paymentLedgerTable } from "@/components/admin/reports/revenue/revenueReportExport";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import OneMemberChip from "@/components/admin/OneMemberChip";

const DEFAULT_ROWS_PER_PAGE = 50;

const FILTER_TRIGGER =
  cn(FORM_SELECT_TRIGGER_CLS, "h-9 text-xs");

const METHOD_FILTER_OPTIONS = REVENUE_METHOD_FILTER_OPTIONS;
const TX_TYPE_FILTER_OPTIONS = REVENUE_TX_TYPE_FILTER_OPTIONS;
const SOURCE_FILTER_OPTIONS = REVENUE_SOURCE_FILTER_OPTIONS;

export default function PaymentLedgerReportPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { rangePreset, setRangePreset, customFrom, setCustomFrom, customTo, setCustomTo, dateRange } = useReportDateRange();
  const { from, to } = dateRange;

  // Initialise filters from the drilldown URL params handed off by the Revenue tab.
  const [searchQuery, setSearchQuery]     = useState(() => searchParams.get("search") ?? "");
  const [filterPackage, setFilterPackage] = useState(() => searchParams.get("packageId") ?? "all");
  const [filterMethod, setFilterMethod]   = useState(() => searchParams.get("method") ?? "all");
  const [filterTxType, setFilterTxType]   = useState(() => searchParams.get("transactionType") ?? "all");
  const [filterSource, setFilterSource]   = useState(() => searchParams.get("source") ?? "all");
  // `?member=` (+ `memberName`): a dashboard card filtered to one person, cleared from its chip.
  // A new address while it is open moves it too, as Source below.
  const memberFromUrl                     = searchParams.get("member") ?? "";
  const [member, setMember]               = useState(memberFromUrl);
  const memberName                        = searchParams.get("memberName");
  useEffect(() => {
    setMember(memberFromUrl);
  }, [memberFromUrl]);
  // Ask opens the ledger on a source (`&source=merch`) or on every source (none); a new address while
  // it is open moves the filter too. The filter is never written to the address, so no loop.
  const sourceFromUrl = searchParams.get("source") ?? "all";
  useEffect(() => {
    setFilterSource(sourceFromUrl);
  }, [sourceFromUrl]);
  const [sortBy, setSortBy]               = useState<"date" | "amount">(() => (searchParams.get("sort") === "amount" ? "amount" : "date"));
  const [page, setPage]                   = useState(1);
  const [rowsPerPage, setRowsPerPage]     = useState(DEFAULT_ROWS_PER_PAGE);

  const ledgerQuery = useQuery({ ...REVENUE_DATA_QUERY, queryFn: fetchPaymentLedger });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: baseData, isPending: isLoading, refetch, isFetching } = ledgerQuery;

  const payments = baseData?.payments ?? EMPTY_PAYMENTS;
  const plans = baseData?.plans ?? EMPTY_PLANS;
  const proofEditedPaymentIds = baseData?.proofEditedIds ?? EMPTY_PROOF_EDITED_IDS;

  const packageOptions = useMemo(() => [...plans].sort((a, b) => a.name.localeCompare(b.name)), [plans]);

  const paymentsInRange = useMemo(() => filterPaymentsInRange(payments, from, to), [payments, from, to]);
  const topFiltered = useMemo(
    () =>
      filterRevenuePayments(paymentsInRange, { packageId: filterPackage, method: filterMethod, transactionType: filterTxType, source: filterSource })
        .filter((p) => !member || paymentForMember(p, member)),
    [paymentsInRange, filterPackage, filterMethod, filterTxType, filterSource, member],
  );
  const filteredLedgerPayments = useMemo(
    () => applyLedgerFilters(topFiltered, { search: searchQuery, method: "all", sortBy }),
    [topFiltered, searchQuery, sortBy],
  );

  useEffect(() => { setPage(1); }, [from, to, searchQuery, filterPackage, filterMethod, filterTxType, filterSource, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredLedgerPayments.length / rowsPerPage));
  const safePage   = Math.min(page, totalPages);
  const pagedRows  = filteredLedgerPayments.slice((safePage - 1) * rowsPerPage, safePage * rowsPerPage);

  const handleExport = (fmt: ReportFileFormat) => {
    const period = { from, to };
    const filters: { label: string; value: string }[] = [];
    if (filterPackage !== "all") filters.push({ label: "Package", value: plans.find((p) => p.id === filterPackage)?.name ?? filterPackage });
    if (filterMethod !== "all") filters.push({ label: "Method", value: METHOD_FILTER_OPTIONS.find((o) => o.value === filterMethod)?.label ?? filterMethod });
    if (filterTxType !== "all") filters.push({ label: "Type", value: TX_TYPE_FILTER_OPTIONS.find((o) => o.value === filterTxType)?.label ?? filterTxType });
    if (filterSource !== "all") filters.push({ label: "Source", value: SOURCE_FILTER_OPTIONS.find((o) => o.value === filterSource)?.label ?? filterSource });
    if (searchQuery.trim()) filters.push({ label: "Search", value: searchQuery.trim() });
    if (member) filters.push({ label: "Member", value: memberName || "One member" });
    const total = sumRevenue(filteredLedgerPayments);
    return downloadReport(
      {
        title: "Payment Ledger",
        period,
        filters,
        kpis: [
          { label: "Revenue", value: total, type: "idr" },
          { label: "Payments", value: filteredLedgerPayments.length, type: "int" },
        ],
        tables: [paymentLedgerTable(filteredLedgerPayments, proofEditedPaymentIds)],
      },
      fmt,
      reportFileName("payment-ledger", period, fmt),
    );
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="PAYMENT LEDGER"
        category={["REPORTS", "REVENUE"]}
        subtitle="Every confirmed membership payment and paid merch order in the selected period."
        actions={
          <>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => navigate("/admin/reports?tab=revenue")}
                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                  aria-label="Back to reports"
                  data-help="report-ledger-back"
                >
                  <ArrowLeft className="w-4 h-4 text-foreground" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Back to reports</TooltipContent>
            </Tooltip>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-help="report-ledger-refresh"
                  onClick={() => refetch()}
                  disabled={isFetching}
                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors disabled:opacity-50 disabled:pointer-events-none"
                  aria-label="Refresh"
                >
                  <RefreshCw className={cn("w-4 h-4 text-foreground", isFetching && "animate-spin")} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Refresh</TooltipContent>
            </Tooltip>
            <span data-help="report-ledger-export" className="inline-flex">
              <ExportButton formats={REPORT_FILE_FORMATS} onExport={handleExport} disabled={filteredLedgerPayments.length === 0} />
            </span>
          </>
        }
      />

      <div data-help="report-ledger-range">
      <ReportDateRangeFilter
        rangePreset={rangePreset}
        onRangePresetChange={setRangePreset}
        customFrom={customFrom}
        customTo={customTo}
        onCustomFromChange={setCustomFrom}
        onCustomToChange={setCustomTo}
        resolvedFrom={from || ""}
        resolvedTo={to || ""}
        onReset={() => { setRangePreset("month"); setCustomFrom(""); setCustomTo(""); }}
      />
      </div>

      <div data-help="report-ledger-table" className="bg-card rounded-xl overflow-hidden">
        <div data-help="report-ledger-filters" className="flex flex-wrap items-center gap-3 px-5 py-4">
          {member && <OneMemberChip name={memberName} onClear={() => setMember("")} />}
          <div data-help="report-ledger-search" className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Name, email, phone or order..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={cn(FORM_INPUT_CLS, "pl-9")}
            />
          </div>

          <Select value={filterSource} onValueChange={setFilterSource}>
            <SelectTrigger data-help="report-ledger-source" className={cn(FILTER_TRIGGER, "w-[150px]", filterSource !== "all" && "border-accent bg-accent/5")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SOURCE_FILTER_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select value={filterPackage} onValueChange={setFilterPackage}>
            <SelectTrigger className={cn(FILTER_TRIGGER, "w-[180px]", filterPackage !== "all" && "border-accent bg-accent/5")}>
              <SelectValue placeholder="All packages" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All packages</SelectItem>
              {packageOptions.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select value={filterMethod} onValueChange={setFilterMethod}>
            <SelectTrigger className={cn(FILTER_TRIGGER, "w-[160px]", filterMethod !== "all" && "border-accent bg-accent/5")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {METHOD_FILTER_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select value={filterTxType} onValueChange={setFilterTxType}>
            <SelectTrigger className={cn(FILTER_TRIGGER, "w-[160px]", filterTxType !== "all" && "border-accent bg-accent/5")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TX_TYPE_FILTER_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select value={sortBy} onValueChange={(v) => setSortBy(v as "date" | "amount")}>
            <SelectTrigger className={cn(FILTER_TRIGGER, "w-[200px]", sortBy !== "date" && "border-accent bg-accent/5")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date">Date (Newest First)</SelectItem>
              <SelectItem value="amount">Amount (Highest First)</SelectItem>
            </SelectContent>
          </Select>

          <span className="text-xs text-muted-foreground/50 whitespace-nowrap">
            {filteredLedgerPayments.length.toLocaleString("id-ID")} payments · {formatIDR(sumRevenue(filteredLedgerPayments))}
          </span>
          {sortBy === "amount" && (
            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-lg border border-accent/30 text-accent bg-accent/10">
              <ArrowUpDown className="w-3 h-3" /> Sorted by amount
            </span>
          )}
        </div>

        {/* A failed read is the recovery box, never an empty list. */}
        {loadFailed(ledgerQuery) ? (
          <AdminLoadFailed title="Couldn't load the payments" queries={[ledgerQuery]} safety={REPORT_LOAD_SAFETY} className="m-4" />
        ) : isLoading ? (
          <div className="p-5 space-y-2">
            {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-10 rounded-lg bg-muted/30 animate-pulse" />)}
            <AdminSlowLine />
          </div>
        ) : (
          <>
            <PaymentLedgerTableView
              rows={pagedRows}
              proofEditedIds={proofEditedPaymentIds}
            />
            {filteredLedgerPayments.length > 0 && (
              <div data-help="report-ledger-pages" className="px-5 pb-4 border-t border-white/[0.06] pt-2">
                <DataPaginationControls
                  totalItems={filteredLedgerPayments.length}
                  currentPage={safePage}
                  totalPages={totalPages}
                  rowsPerPage={rowsPerPage}
                  onRowsPerPageChange={(r) => { setRowsPerPage(r); setPage(1); }}
                  onPageChange={setPage}
                  itemLabel="payments"
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
