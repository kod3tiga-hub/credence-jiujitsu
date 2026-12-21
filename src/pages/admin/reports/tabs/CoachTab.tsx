import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { downloadReport, reportFileName, type ReportFileFormat } from "@/lib/reportExport";
import { cn } from "@/lib/utils";
import { StatBar } from "@/components/admin/StatBar";
import ReportHighlightCard from "@/components/admin/reports/ReportHighlightCard";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Trophy, Gauge } from "lucide-react";
import CoachPerformanceTableView from "@/components/admin/reports/coach/CoachPerformanceTableView";
import CoachAttendanceTableView from "@/components/admin/reports/coach/CoachAttendanceTableView";
import CoachDetailPanel from "@/components/admin/reports/coach/CoachDetailPanel";
import {
  fetchCoachAttendance,
  sortCoachAttendance,
  type CoachAttendanceSortCol,
  type CoachAttendanceSortDir,
} from "@/components/admin/reports/coach/coachAttendanceData";
import ReportCardTitle from "@/components/admin/reports/ReportCardTitle";
import ReportDelta from "@/components/admin/reports/ReportDelta";
import ReportInsightsCard from "@/components/admin/reports/ReportInsightsCard";
import { ReportSection, ReportSectionNav } from "@/components/admin/reports/ReportSection";
import { coachInsights } from "@/components/admin/reports/reportInsights";
import { coachAttendanceTotals, coachClassTotals } from "@/components/admin/reports/coach/coachReportExport";
import { coachTabDocument } from "@/components/admin/reports/coach/coachTabDocument";
import { REPORT_FILE_SLUG } from "@/lib/reportTabs";
import {
  fetchCoachReport,
  filterClassRecords,
  buildCoachStats,
  sortCoachStats,
  pct,
  LEVEL_OPTIONS,
  STATUS_OPTIONS,
  type CoachStat,
  type CoachSortCol as SortCol,
  type CoachSortDir as SortDir,
} from "@/components/admin/reports/coach/coachReportData";
import type { ComparisonPeriod, RegisterExportFn } from "../AdminReports";
import type { ReportDateRange } from "@/types/report";
import { FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { todayJakartaYmd } from "@/lib/format";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";

const NO_ATTENDANCE: Awaited<ReturnType<typeof fetchCoachAttendance>> = [];

const CHART_1 = "hsl(var(--accent))"; // Classes handled
const CHART_2 = "#60a5fa";            // gym-blue - Average attendance
const CHART_3 = "#fbbf24";            // gym-amber - Capacity usage

const PREVIEW_LIMIT = 5;

// Mini bar chart (house style - no recharts)

function MiniBarChart({
  title, data, color, suffix = "",
}: {
  title: string;
  data: { label: string; value: number; display: string }[];
  color: string;
  suffix?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="bg-card rounded-xl p-5">
      <h3 className="text-sm font-black tracking-wide text-accent mb-5">{title}</h3>
      {data.length === 0 ? (
        <p className="text-xs text-muted-foreground py-12 text-center">No data for this period.</p>
      ) : (
        <div>
          <div className="flex items-end gap-2 h-40">
            {data.map((d) => {
              const h = (d.value / max) * 100;
              return (
                <div key={d.label} className="flex-1 min-w-[30px] flex flex-col items-center justify-end gap-1.5 h-full">
                  <span className="text-[9px] text-muted-foreground tabular-nums whitespace-nowrap">
                    {d.display}{suffix}
                  </span>
                  <div
                    className="w-full rounded-t-md transition-[height]"
                    style={{ height: `${h}%`, backgroundColor: color }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex gap-2 pt-1.5">
            {data.map((d) => (
              <div key={d.label} className="flex-1 min-w-[30px] text-[9px] text-muted-foreground text-center truncate">
                {d.label}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface Props {
  onRegisterExport: RegisterExportFn;
  dateRange: ReportDateRange;
  comparison: ComparisonPeriod | null;
}

export default function CoachTab({ onRegisterExport, dateRange, comparison }: Props) {
  const navigate = useNavigate();
  const fromDate = dateRange.from || "2020-01-01";
  const toDate   = dateRange.to   || todayJakartaYmd();

  const [filterCoach,  setFilterCoach]  = useState("all");
  const [filterType,   setFilterType]   = useState("all");
  const [filterLevel,  setFilterLevel]  = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [selectedCoachId, setSelectedCoachId] = useState<string | null>(null);
  const [sortCol, setSortCol] = useState<SortCol>("classes");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  // Reset filters + selection when the shared date range changes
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

  // The same report over the comparison period, for the ▲▼ under each figure.
  const { data: previousData } = useQuery({
    queryKey: ["admin", "coach-reports", comparison?.from, comparison?.to],
    queryFn: () => fetchCoachReport(comparison!.from, comparison!.to),
    enabled: !!comparison,
    staleTime: 60_000,
  });
  const { data: previousAttendance } = useQuery({
    queryKey: ["admin", "coach-attendance-report", comparison?.from, comparison?.to],
    queryFn: () => fetchCoachAttendance(comparison!.from, comparison!.to),
    enabled: !!comparison,
    staleTime: 60_000,
  });

  const allClasses = useMemo(() => data?.classes ?? [], [data]);
  const coachMeta  = useMemo(() => data?.coaches ?? {}, [data]);

  // Coach attendance (photo check-in recap, server-aggregated)

  const [attSortCol, setAttSortCol] = useState<CoachAttendanceSortCol>("assigned");
  const [attSortDir, setAttSortDir] = useState<CoachAttendanceSortDir>("desc");

  const attendanceQuery = useQuery({
    queryKey: ["admin", "coach-attendance-report", fromDate, toDate],
    queryFn: () => fetchCoachAttendance(fromDate, toDate),
    staleTime: 60_000,
  });
  const { data: attendanceRows = NO_ATTENDANCE } = attendanceQuery;

  const sortedAttendance = useMemo(
    () => sortCoachAttendance(attendanceRows, attSortCol, attSortDir),
    [attendanceRows, attSortCol, attSortDir],
  );
  const attendancePreview = useMemo(() => sortedAttendance.slice(0, PREVIEW_LIMIT), [sortedAttendance]);

  const handleAttendanceSort = (col: CoachAttendanceSortCol) => {
    if (attSortCol === col) setAttSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setAttSortCol(col); setAttSortDir(col === "coach" ? "asc" : "desc"); }
  };

  const coachFilterOptions = useMemo(() => {
    const ids = new Set(allClasses.flatMap((c) => c.coachIds));
    return [...ids]
      .map((id) => ({ id, name: coachMeta[id]?.name ?? "Unknown" }))
      .filter((c) => c.id)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allClasses, coachMeta]);

  const typeOptions = useMemo(
    () => [...new Set(allClasses.map((c) => c.className))].sort(),
    [allClasses],
  );

  const filteredClasses = useMemo(
    () => filterClassRecords(allClasses, { filterCoach, filterType, filterLevel, filterStatus }),
    [allClasses, filterCoach, filterType, filterLevel, filterStatus],
  );

  const coachStats = useMemo<CoachStat[]>(
    () => buildCoachStats(filteredClasses, filterCoach, coachMeta),
    [filteredClasses, filterCoach, coachMeta],
  );

  const activeStats = useMemo(() => coachStats.filter((s) => s.isActive), [coachStats]);

  const curTotals = useMemo(() => coachClassTotals(filteredClasses), [filteredClasses]);
  const prevTotals = useMemo(
    () => (comparison && previousData
      ? coachClassTotals(filterClassRecords(previousData.classes, { filterCoach, filterType, filterLevel, filterStatus }))
      : null),
    [comparison, previousData, filterCoach, filterType, filterLevel, filterStatus],
  );
  const curAttendance = useMemo(() => coachAttendanceTotals(attendanceRows), [attendanceRows]);
  const prevAttendance = useMemo(
    () => (comparison && previousAttendance ? coachAttendanceTotals(previousAttendance) : null),
    [comparison, previousAttendance],
  );
  const insights = useMemo(
    () => coachInsights({ stats: coachStats, attendance: attendanceRows, current: curTotals, previous: prevTotals, compareLabel: comparison?.label }),
    [coachStats, attendanceRows, curTotals, prevTotals, comparison?.label],
  );

  const activeCoachCount = useMemo(
    () => Object.values(coachMeta).filter((c) => c.isActive).length,
    [coachMeta],
  );

  const avgClassesPerCoach = activeStats.length > 0
    ? activeStats.reduce((s, c) => s + c.totalClasses, 0) / activeStats.length : 0;
  const avgAttendancePerCoach = activeStats.length > 0
    ? activeStats.reduce((s, c) => s + c.avgAttendance, 0) / activeStats.length : 0;

  const highestAttendance = useMemo(
    () => [...activeStats].sort((a, b) => b.totalAttended - a.totalAttended)[0] ?? null,
    [activeStats],
  );
  const mostScheduledCoach = useMemo(
    () => [...coachStats].sort((a, b) => b.totalClasses - a.totalClasses)[0] ?? null,
    [coachStats],
  );
  const bestCapacity = useMemo(
    () => [...activeStats].sort((a, b) => b.avgCapacityUsage - a.avgCapacityUsage)[0] ?? null,
    [activeStats],
  );

  // Short, unique per-coach labels: prefer first name, but fall back to the full
  // name when first names collide.
  const chartLabelOf = useMemo(() => {
    const firstNameCounts: Record<string, number> = {};
    for (const s of activeStats) firstNameCounts[s.firstName] = (firstNameCounts[s.firstName] ?? 0) + 1;
    return (s: CoachStat) => (firstNameCounts[s.firstName] > 1 ? s.name : s.firstName);
  }, [activeStats]);

  const chartClasses    = activeStats.map((s) => ({ label: chartLabelOf(s), value: s.totalClasses, display: String(s.totalClasses) }));
  const chartAttendance = activeStats.map((s) => ({ label: chartLabelOf(s), value: s.avgAttendance, display: s.avgAttendance.toFixed(1) }));
  const chartCapacity   = activeStats.map((s) => ({ label: chartLabelOf(s), value: s.avgCapacityUsage * 100, display: (s.avgCapacityUsage * 100).toFixed(1) }));

  const sortedRows = useMemo(() => sortCoachStats(coachStats, sortCol, sortDir), [coachStats, sortCol, sortDir]);
  const previewRows = useMemo(() => sortedRows.slice(0, PREVIEW_LIMIT), [sortedRows]);

  const handleSort = (col: SortCol) => {
    if (sortCol === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortCol(col); setSortDir(col === "coach" ? "asc" : "desc"); }
  };

  const selectedCoach = useMemo(
    () => coachStats.find((s) => s.id === selectedCoachId) ?? null,
    [coachStats, selectedCoachId],
  );

  // Carry the active date window to the full-list page via URL params.
  const rangeQuery = useMemo(() => {
    if (!dateRange.from || !dateRange.to) return "";
    const params = new URLSearchParams({ reportRange: "custom", reportFrom: dateRange.from, reportTo: dateRange.to });
    return `?${params.toString()}`;
  }, [dateRange.from, dateRange.to]);
  // Opened by each card title.
  const openPerformanceList = () => navigate(`/admin/reports/coach/performance${rangeQuery}`);
  const openAttendanceList = () => navigate(`/admin/reports/coach/attendance${rangeQuery}`);

  const exportRef   = useRef<(fmt: ReportFileFormat) => Promise<void>>(async () => {});
  exportRef.current = (fmt) => {
    const period = { from: fromDate, to: toDate };
    return downloadReport(
      coachTabDocument({
        report: data ?? { classes: [], coaches: {} },
        attendance: attendanceRows,
        previous: previousData ?? null,
        previousAttendance: previousAttendance ?? null,
        period,
        comparison,
        options: { filterCoach, filterType, filterLevel, filterStatus, sortCol, sortDir, attSortCol, attSortDir },
      }),
      fmt,
      reportFileName(REPORT_FILE_SLUG.coach, period, fmt),
    );
  };
  useEffect(() => { onRegisterExport((fmt) => exportRef.current(fmt)); }, [onRegisterExport]);

  if (isLoading) {
    return (
      <div className="space-y-4 pt-4">
        <div className="h-[76px] rounded-xl bg-card animate-pulse" />
        <div className="h-[68px] rounded-xl bg-card animate-pulse" />
        <div className="h-16 rounded-xl bg-card animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {[...Array(3)].map((_, i) => <div key={i} className="h-64 rounded-xl bg-card animate-pulse" />)}
        </div>
        <div className="h-96 rounded-xl bg-card animate-pulse" />
        <AdminSlowLine />
      </div>
    );
  }

  // A failed read is the recovery box, never a period of zeros.
  if (loadFailed(reportQuery, attendanceQuery)) {
    return (
      <div className="pt-4">
        <AdminLoadFailed title="Couldn't load the coach figures" queries={[reportQuery, attendanceQuery]} safety={REPORT_LOAD_SAFETY} />
      </div>
    );
  }

  const hasFilters = filterCoach !== "all" || filterType !== "all" || filterLevel !== "all" || filterStatus !== "all";
  const triggerCls = cn(FORM_SELECT_TRIGGER_CLS, "h-9 text-xs");

  return (
    <div className="space-y-8 pt-2">
      <ReportSectionNav tab="coach" sections={["summary", "highlights", "breakdown", "lists"]} />

      {/*  Filters (inline row above the stats - matches the class report)  */}
      <div data-help="reports-coach-filters" className="flex items-center gap-2 overflow-x-auto">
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

      <ReportSection tab="coach" id="summary">
        <div data-help="reports-coach-insights">
          <ReportInsightsCard insights={insights} />
        </div>

        {/*  KPI row 1 - counts (system design StatBar)  */}
        <div data-help="reports-coach-kpis">
        <StatBar stats={[
          { label: "ACTIVE COACHES",         value: String(activeCoachCount) },
          { label: "CLASSES IN PERIOD",      value: filteredClasses.length.toLocaleString("id-ID"),
            trend: <ReportDelta current={curTotals.classes} previous={prevTotals?.classes} /> },
          { label: "AVG CLASSES / COACH",    value: avgClassesPerCoach.toFixed(1) },
          { label: "AVG ATTENDANCE / COACH", value: avgAttendancePerCoach.toFixed(1) },
          { label: "MISSED SESSIONS",        value: curAttendance.missed.toLocaleString("id-ID"),
            tone: "error",
            trend: <ReportDelta current={curAttendance.missed} previous={prevAttendance?.missed} lowerIsBetter /> },
        ]} />
        </div>
      </ReportSection>

      <ReportSection tab="coach" id="highlights">
        <div data-help="reports-coach-highlight">
        <ReportHighlightCard
          eyebrow="Most Scheduled Coach"
          title={mostScheduledCoach?.name ?? ""}
          metric={mostScheduledCoach?.totalClasses.toLocaleString("id-ID") ?? "0"}
          metricLabel="Classes"
          badge="Coach Report"
          description={
            mostScheduledCoach
              ? `${mostScheduledCoach.totalBooked.toLocaleString("id-ID")} booked · ${mostScheduledCoach.totalAttended.toLocaleString("id-ID")} attended`
              : undefined
          }
          emptyTitle="No coach activity yet"
          emptyDescription="No coach classes were found in the selected period."
          onClick={mostScheduledCoach ? () => setSelectedCoachId(mostScheduledCoach.id) : undefined}
        />
        </div>

        {/*  KPI row 2 - leaders (system design StatBar)  */}
        <div data-help="reports-coach-leaders">
        <StatBar stats={[
          {
            label: (
              <span className="inline-flex items-center gap-1.5">
                <Trophy className="h-3 w-3 shrink-0 text-muted-foreground/40" />
                HIGHEST ATTENDANCE
              </span>
            ),
            value: highestAttendance?.name ?? "—",
            valueClass: "!text-base !shrink !min-w-0 truncate",
            sublabel: highestAttendance ? `${highestAttendance.totalAttended} attended` : undefined,
          },
          {
            label: (
              <span className="inline-flex items-center gap-1.5">
                <Gauge className="h-3 w-3 shrink-0 text-muted-foreground/40" />
                BEST CAPACITY USAGE
              </span>
            ),
            value: bestCapacity?.name ?? "—",
            valueClass: "!text-base !shrink !min-w-0 truncate",
            sublabel: bestCapacity ? pct(bestCapacity.avgCapacityUsage) : undefined,
          },
        ]} />
        </div>
      </ReportSection>

      <ReportSection tab="coach" id="breakdown">
        <div data-help="reports-coach-charts" className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <MiniBarChart title="CLASSES HANDLED BY COACH"   data={chartClasses}    color={CHART_1} />
          <MiniBarChart title="AVG ATTENDANCE BY COACH"     data={chartAttendance} color={CHART_2} />
          <MiniBarChart title="CAPACITY USAGE BY COACH"     data={chartCapacity}   color={CHART_3} suffix="%" />
        </div>
      </ReportSection>

      <ReportSection tab="coach" id="lists">
        {/*  Coach performance table (preview - full list on its own page)  */}
        <div data-help="reports-coach-performance" className="bg-card rounded-xl overflow-hidden">
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/[0.06]">
            <div className="min-w-0">
              <ReportCardTitle className="text-sm sm:text-base font-black tracking-wide text-accent" data-help="reports-coach-performance-more" onShowMore={openPerformanceList}>COACH PERFORMANCE</ReportCardTitle>
              <p className="text-[11px] text-muted-foreground/60 mt-1 leading-snug">
                Only coaches with booked sessions in the selected period appear here. The “Active Coaches” count above includes every active coach, even those with no bookings yet.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-xs text-muted-foreground">{sortedRows.length} coaches</span>
            </div>
          </div>

          {sortedRows.length === 0 ? (
            <p className="text-sm text-muted-foreground px-5 py-8">No coach activity for the selected filters.</p>
          ) : (
            <CoachPerformanceTableView
              rows={previewRows}
              sortCol={sortCol}
              sortDir={sortDir}
              onSort={handleSort}
              selectedCoachId={selectedCoachId}
              onSelectCoach={setSelectedCoachId}
            />
          )}
        </div>

        {/*  Coach attendance (preview - full list on its own page)  */}
        <div data-help="reports-coach-attendance" className="bg-card rounded-xl overflow-hidden">
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/[0.06]">
            <div className="min-w-0">
              <ReportCardTitle className="text-sm sm:text-base font-black tracking-wide text-accent" data-help="reports-coach-attendance-more" onShowMore={openAttendanceList}>COACH ATTENDANCE</ReportCardTitle>
              <p className="text-[11px] text-muted-foreground/60 mt-1 leading-snug">
                Photo check-in per taught session. “Missed” is an assigned session with no check-in once it ended.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-xs text-muted-foreground">{sortedAttendance.length} coaches</span>
            </div>
          </div>

          {sortedAttendance.length === 0 ? (
            <p className="text-sm text-muted-foreground px-5 py-8">No assigned sessions in the selected period.</p>
          ) : (
            <CoachAttendanceTableView
              rows={attendancePreview}
              sortCol={attSortCol}
              sortDir={attSortDir}
              onSort={handleAttendanceSort}
            />
          )}
        </div>
      </ReportSection>

      {selectedCoach && (
        <CoachDetailPanel coach={selectedCoach} onClose={() => setSelectedCoachId(null)} />
      )}
    </div>
  );
}
