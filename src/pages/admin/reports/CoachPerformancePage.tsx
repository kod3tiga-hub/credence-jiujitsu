import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { ArrowLeft } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ReportDateRangeFilter } from "@/components/admin/reports/ReportDateRangeFilter";
import ExportButton from "@/components/shared/ExportButton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { downloadReport, reportFileName, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import { coachClassTotals, coachPerformanceTable } from "@/components/admin/reports/coach/coachReportExport";
import { useReportDateRange } from "@/hooks/useReportDateRange";
import CoachPerformanceTableView from "@/components/admin/reports/coach/CoachPerformanceTableView";
import CoachDetailPanel from "@/components/admin/reports/coach/CoachDetailPanel";
import { FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import {
  fetchCoachReport,
  filterClassRecords,
  buildCoachStats,
  sortCoachStats,
  LEVEL_OPTIONS,
  STATUS_OPTIONS,
  type CoachStat,
  type CoachSortCol,
  type CoachSortDir,
} from "@/components/admin/reports/coach/coachReportData";
import { todayJakartaYmd } from "@/lib/format";

export default function CoachPerformancePage() {
  const navigate = useNavigate();
  const { rangePreset, setRangePreset, customFrom, setCustomFrom, customTo, setCustomTo, dateRange } = useReportDateRange();

  const today    = todayJakartaYmd();
  const fromDate = dateRange.from || "2020-01-01";
  const toDate   = dateRange.to   || today;

  const [filterCoach,  setFilterCoach]  = useState("all");
  const [filterType,   setFilterType]   = useState("all");
  const [filterLevel,  setFilterLevel]  = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [selectedCoachId, setSelectedCoachId] = useState<string | null>(null);
  const [sortCol, setSortCol] = useState<CoachSortCol>("classes");
  const [sortDir, setSortDir] = useState<CoachSortDir>("desc");

  useEffect(() => {
    setFilterCoach("all");
    setFilterType("all");
    setFilterLevel("all");
    setFilterStatus("all");
    setSelectedCoachId(null);
  }, [fromDate, toDate]);

  const reportQuery = useQuery({
    queryKey: ["admin", "coach-reports", fromDate, toDate],
    queryFn: () => fetchCoachReport(fromDate, toDate),
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data, isPending: isLoading } = reportQuery;

  const allClasses = useMemo(() => data?.classes ?? [], [data]);
  const coachMeta  = useMemo(() => data?.coaches ?? {}, [data]);

  const coachFilterOptions = useMemo(() => {
    const ids = new Set(allClasses.flatMap((c) => c.coachIds));
    return [...ids]
      .map((id) => ({ id, name: coachMeta[id]?.name ?? "Unknown" }))
      .filter((c) => c.id)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allClasses, coachMeta]);

  const typeOptions = useMemo(() => [...new Set(allClasses.map((c) => c.className))].sort(), [allClasses]);

  const filteredClasses = useMemo(
    () => filterClassRecords(allClasses, { filterCoach, filterType, filterLevel, filterStatus }),
    [allClasses, filterCoach, filterType, filterLevel, filterStatus],
  );

  const coachStats = useMemo<CoachStat[]>(
    () => buildCoachStats(filteredClasses, filterCoach, coachMeta),
    [filteredClasses, filterCoach, coachMeta],
  );

  const sortedRows = useMemo(() => sortCoachStats(coachStats, sortCol, sortDir), [coachStats, sortCol, sortDir]);

  const handleSort = (col: CoachSortCol) => {
    if (sortCol === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortCol(col); setSortDir(col === "coach" ? "asc" : "desc"); }
  };

  const selectedCoach = useMemo(
    () => coachStats.find((s) => s.id === selectedCoachId) ?? null,
    [coachStats, selectedCoachId],
  );

  const hasFilters = filterCoach !== "all" || filterType !== "all" || filterLevel !== "all" || filterStatus !== "all";
  const triggerCls = cn(FORM_SELECT_TRIGGER_CLS, "h-9 text-xs");
  const handleExport = (fmt: ReportFileFormat) => {
    const period = { from: fromDate, to: toDate };
    const totals = coachClassTotals(filteredClasses);
    const filters: { label: string; value: string }[] = [];
    if (filterCoach !== "all") filters.push({ label: "Coach", value: coachMeta[filterCoach]?.name ?? filterCoach });
    if (filterType !== "all") filters.push({ label: "Class", value: filterType });
    if (filterLevel !== "all") filters.push({ label: "Level", value: filterLevel });
    if (filterStatus !== "all") filters.push({ label: "Status", value: filterStatus });
    return downloadReport(
      {
        title: "Coach Performance",
        period,
        filters,
        kpis: [
          { label: "Coaches", value: sortedRows.length, type: "int" },
          { label: "Classes taught", value: totals.classes, type: "int" },
          { label: "Students attended", value: totals.attended, type: "int" },
          { label: "No-shows", value: totals.noShow, type: "int" },
        ],
        tables: [coachPerformanceTable(sortedRows)],
      },
      fmt,
      reportFileName("coach-performance", period, fmt),
    );
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="COACH PERFORMANCE"
        category={["REPORTS", "COACH"]}
        subtitle="Every coach with booked sessions in the selected period. Click a row for the full breakdown."
        actions={
          <>
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => navigate("/admin/reports?tab=coach")}
                  className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                  aria-label="Back to reports"
                  data-help="report-coach-performance-back"
                >
                  <ArrowLeft className="w-4 h-4 text-foreground" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Back to reports</TooltipContent>
            </Tooltip>
            <span data-help="report-coach-performance-export" className="inline-flex">
              <ExportButton formats={REPORT_FILE_FORMATS} onExport={handleExport} disabled={sortedRows.length === 0} />
            </span>
          </>
        }
      />

      <div data-help="report-coach-performance-range">
      <ReportDateRangeFilter
        rangePreset={rangePreset}
        onRangePresetChange={setRangePreset}
        customFrom={customFrom}
        customTo={customTo}
        onCustomFromChange={setCustomFrom}
        onCustomToChange={setCustomTo}
        resolvedFrom={fromDate}
        resolvedTo={toDate}
        onReset={() => { setRangePreset("month"); setCustomFrom(""); setCustomTo(""); }}
      />
      </div>

      <div data-help="report-coach-performance-filters" className="flex items-center gap-2 overflow-x-auto">
        <Select value={filterCoach} onValueChange={setFilterCoach}>
          <SelectTrigger className={cn(triggerCls, "min-w-[160px]", filterCoach !== "all" && "border-accent bg-accent/5")}>
            <SelectValue placeholder="All coaches" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All coaches</SelectItem>
            {coachFilterOptions.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className={cn(triggerCls, "min-w-[150px]", filterType !== "all" && "border-accent bg-accent/5")}>
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {typeOptions.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filterLevel} onValueChange={setFilterLevel}>
          <SelectTrigger className={cn(triggerCls, "min-w-[130px]", filterLevel !== "all" && "border-accent bg-accent/5")}>
            <SelectValue placeholder="All levels" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All levels</SelectItem>
            {LEVEL_OPTIONS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className={cn(triggerCls, "min-w-[130px]", filterStatus !== "all" && "border-accent bg-accent/5")}>
            <SelectValue placeholder="All status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All status</SelectItem>
            {STATUS_OPTIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>

        {hasFilters && (
          <button
            type="button"
            onClick={() => { setFilterCoach("all"); setFilterType("all"); setFilterLevel("all"); setFilterStatus("all"); }}
            className="rounded-xl bg-card border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors"
          >
            Clear
          </button>
        )}

        {hasFilters && (
          <span className="text-xs text-muted-foreground/50 whitespace-nowrap">
            {filteredClasses.length} of {allClasses.length} classes
          </span>
        )}
      </div>

      <div data-help="report-coach-performance-table" className="bg-card rounded-xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-white/[0.06]">
          <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">COACH PERFORMANCE</h2>
          <span className="text-xs text-muted-foreground">{sortedRows.length} coaches</span>
        </div>

        {/* A failed read is the recovery box, never an empty list. */}
        {loadFailed(reportQuery) ? (
          <AdminLoadFailed title="Couldn't load the coach figures" queries={[reportQuery]} safety={REPORT_LOAD_SAFETY} className="m-4" />
        ) : isLoading ? (
          <div className="p-5 space-y-2">
            {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-10 rounded-lg bg-muted/30 animate-pulse" />)}
            <AdminSlowLine />
          </div>
        ) : sortedRows.length === 0 ? (
          <p className="text-sm text-muted-foreground px-5 py-8">No coach activity for the selected filters.</p>
        ) : (
          <CoachPerformanceTableView
            rows={sortedRows}
            sortCol={sortCol}
            sortDir={sortDir}
            onSort={handleSort}
            selectedCoachId={selectedCoachId}
            onSelectCoach={setSelectedCoachId}
          />
        )}
      </div>

      {selectedCoach && (
        <CoachDetailPanel coach={selectedCoach} onClose={() => setSelectedCoachId(null)} />
      )}
    </div>
  );
}
