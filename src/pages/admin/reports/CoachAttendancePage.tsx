import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { ArrowLeft } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ReportDateRangeFilter } from "@/components/admin/reports/ReportDateRangeFilter";
import { StatBar } from "@/components/admin/StatBar";
import ExportButton from "@/components/shared/ExportButton";
import CoachAttendanceTableView from "@/components/admin/reports/coach/CoachAttendanceTableView";
import { downloadReport, reportFileName, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import { coachAttendanceTable, coachAttendanceTotals } from "@/components/admin/reports/coach/coachReportExport";
import { useReportDateRange } from "@/hooks/useReportDateRange";
import {
  fetchCoachAttendance,
  sortCoachAttendance,
  type CoachAttendanceSortCol,
  type CoachAttendanceSortDir,
} from "@/components/admin/reports/coach/coachAttendanceData";
import { todayJakartaYmd } from "@/lib/format";

/** Full list behind Reports → Coach → Coach Attendance. */
export default function CoachAttendancePage() {
  const navigate = useNavigate();
  const { rangePreset, setRangePreset, customFrom, setCustomFrom, customTo, setCustomTo, dateRange } =
    useReportDateRange();

  const today = todayJakartaYmd();
  const fromDate = dateRange.from || "2020-01-01";
  const toDate = dateRange.to || today;

  const [sortCol, setSortCol] = useState<CoachAttendanceSortCol>("assigned");
  const [sortDir, setSortDir] = useState<CoachAttendanceSortDir>("desc");

  const attendanceQuery = useQuery({
    queryKey: ["admin", "coach-attendance-report", fromDate, toDate],
    queryFn: () => fetchCoachAttendance(fromDate, toDate),
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: rows = [], isPending: isLoading } = attendanceQuery;

  const sortedRows = useMemo(() => sortCoachAttendance(rows, sortCol, sortDir), [rows, sortCol, sortDir]);

  const totals = useMemo(() => coachAttendanceTotals(rows), [rows]);

  const handleSort = (col: CoachAttendanceSortCol) => {
    if (sortCol === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortCol(col); setSortDir(col === "coach" ? "asc" : "desc"); }
  };

  const handleExport = (fmt: ReportFileFormat) => {
    const period = { from: fromDate, to: toDate };
    return downloadReport(
      {
        title: "Coach Attendance",
        period,
        kpis: [
          { label: "Assigned sessions", value: totals.assigned, type: "int" },
          { label: "Checked in", value: totals.attended, type: "int" },
          { label: "Late", value: totals.late, type: "int" },
          { label: "Missed", value: totals.missed, type: "int" },
          { label: "Hours taught", value: totals.hours, type: "decimal" },
          { label: "Attendance rate", value: totals.rate, type: "pct" },
        ],
        tables: [coachAttendanceTable(sortedRows)],
      },
      fmt,
      reportFileName("coach-attendance", period, fmt),
    );
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="COACH ATTENDANCE"
        subtitle="Photo check-in per taught session · Missed = assigned with no check-in once the session ended."
        actions={
          <>
            <button
              type="button"
              onClick={() => navigate("/admin/reports?tab=coach")}
              className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
              aria-label="Back to Coach report"
              data-help="report-coach-attendance-back"
            >
              <ArrowLeft className="w-4 h-4 text-foreground" />
            </button>
            <span data-help="report-coach-attendance-export" className="inline-flex">
              <ExportButton formats={REPORT_FILE_FORMATS} onExport={handleExport} disabled={rows.length === 0} />
            </span>
          </>
        }
      />

      <div data-help="report-coach-attendance-range">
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

      <div data-help="report-coach-attendance-stats">
      <StatBar stats={[
        { label: "ASSIGNED SESSIONS", value: totals.assigned.toLocaleString("id-ID") },
        { label: "ATTENDED", value: totals.attended.toLocaleString("id-ID") },
        { label: "LATE", value: String(totals.late), tone: "warning" },
        { label: "MISSED", value: String(totals.missed), tone: "error" },
        { label: "HOURS TAUGHT", value: totals.hours.toFixed(1) },
        { label: "ATTENDANCE", value: `${totals.rate.toFixed(0)}%` },
      ]} />
      </div>

      <div data-help="report-coach-attendance-table" className="bg-card rounded-xl overflow-hidden">
        {/* A failed read is the recovery box, never an empty list. */}
        {loadFailed(attendanceQuery) ? (
          <AdminLoadFailed title="Couldn't load the coach attendance" queries={[attendanceQuery]} safety={REPORT_LOAD_SAFETY} className="m-4" />
        ) : isLoading ? (
          <div>
            <div className="h-64 animate-pulse bg-card" />
            <AdminSlowLine className="p-4" />
          </div>
        ) : sortedRows.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">
            No assigned sessions in the selected period.
          </p>
        ) : (
          <CoachAttendanceTableView
            rows={sortedRows}
            sortCol={sortCol}
            sortDir={sortDir}
            onSort={handleSort}
          />
        )}
      </div>
    </div>
  );
}
