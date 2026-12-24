import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine, REPORT_LOAD_SAFETY } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ReportDateRangeFilter } from "@/components/admin/reports/ReportDateRangeFilter";
import { StatBar } from "@/components/admin/StatBar";
import ExportButton from "@/components/shared/ExportButton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import MemberAttendanceTableView from "@/components/admin/reports/members/MemberAttendanceTableView";
import { MEMBERS_REPORT_QUERY, fetchMembersReportData } from "@/components/admin/reports/members/membersReportData";
import { formatDate } from "@/components/admin/reports/members/membersReportAnalytics";
import {
  ALL_CLASSES,
  buildMemberAttendanceRows,
  classOptionsFrom,
  fetchAttendedVisits,
  beltText,
  sortMemberAttendance,
  type MemberAttendanceSortCol,
  type MemberAttendanceSortDir,
} from "@/components/admin/reports/members/memberAttendanceData";
import { downloadReport, reportFileName, REPORT_FILE_FORMATS, type ReportFileFormat } from "@/lib/reportExport";
import { useReportDateRange } from "@/hooks/useReportDateRange";
import { todayJakartaYmd } from "@/lib/format";
import { FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";

/** Reports → Members → Member Attendance: classes attended per member, by period and class. */
export default function MemberAttendancePage() {
  const navigate = useNavigate();
  const { rangePreset, setRangePreset, customFrom, setCustomFrom, customTo, setCustomTo, dateRange } =
    useReportDateRange();

  const today = todayJakartaYmd();
  const fromDate = dateRange.from || "2020-01-01";
  const toDate = dateRange.to || today;

  const [classKey, setClassKey] = useState<string>(ALL_CLASSES);
  const [sortCol, setSortCol] = useState<MemberAttendanceSortCol>("attended");
  const [sortDir, setSortDir] = useState<MemberAttendanceSortDir>("desc");

  // Same key as the Members tab, so the member list is shared from the cache.
  const membersQuery = useQuery({ ...MEMBERS_REPORT_QUERY, queryFn: fetchMembersReportData });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: membersData, isPending: membersLoading } = membersQuery;

  const visitsQuery = useQuery({
    queryKey: ["admin", "member-attendance", fromDate, toDate],
    queryFn: () => fetchAttendedVisits(fromDate, toDate),
    staleTime: 60_000,
  });
  const { data: visits = [], isPending: visitsLoading } = visitsQuery;

  const classOptions = useMemo(() => classOptionsFrom(visits), [visits]);

  // A class that nobody attended in the new period is no longer an option.
  useEffect(() => {
    if (classKey !== ALL_CLASSES && !classOptions.some((c) => c.key === classKey)) setClassKey(ALL_CLASSES);
  }, [classOptions, classKey]);

  const rows = useMemo(
    () => buildMemberAttendanceRows(membersData?.members ?? [], visits, classKey),
    [membersData, visits, classKey],
  );
  const sortedRows = useMemo(() => sortMemberAttendance(rows, sortCol, sortDir), [rows, sortCol, sortDir]);

  const totals = useMemo(() => {
    const attended = rows.reduce((s, r) => s + r.attended, 0);
    return {
      members: rows.length,
      attended,
      average: rows.length > 0 ? attended / rows.length : 0,
      kids: rows.filter((r) => r.memberType === "child").length,
    };
  }, [rows]);

  const classLabel = classKey === ALL_CLASSES
    ? "All classes"
    : classOptions.find((c) => c.key === classKey)?.label ?? "All classes";

  const handleSort = (col: MemberAttendanceSortCol) => {
    if (sortCol === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortCol(col); setSortDir(col === "name" ? "asc" : "desc"); }
  };

  const handleExport = (fmt: ReportFileFormat) => {
    const period = { from: fromDate, to: toDate };
    return downloadReport(
      {
        title: "Member Attendance",
        period,
        filters: classKey === ALL_CLASSES ? [] : [{ label: "Class", value: classLabel }],
        kpis: [
          { label: "Members who trained", value: totals.members, type: "int" },
          { label: "Check-ins", value: totals.attended, type: "int" },
          { label: "Check-ins per member", value: totals.average, type: "decimal" },
          { label: "Kids", value: totals.kids, type: "int" },
        ],
        tables: [{
          title: "Member Attendance",
          note: classLabel,
          columns: [
            { key: "name", label: "Member" },
            { key: "type", label: "Type" },
            { key: "belt", label: "Belt" },
            { key: "attended", label: "Check-ins", type: "int", total: "sum" },
            { key: "classCount", label: "Different classes", type: "int" },
            { key: "lastAttended", label: "Last check-in", type: "date" },
          ],
          rows: sortedRows.map((r) => ({
            name: r.name,
            type: r.memberType === "child" ? "Kids" : "Adult",
            belt: beltText(r.beltRank, r.beltStripes),
            attended: r.attended,
            classCount: r.classCount,
            lastAttended: r.lastAttended,
          })),
        }],
      },
      fmt,
      reportFileName("member-attendance", period, fmt),
    );
  };

  const isLoading = membersLoading || visitsLoading;

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="MEMBER ATTENDANCE"
        subtitle="Classes attended per member in the selected period · filter by class."
        actions={
          <>
            <button
              type="button"
              onClick={() => navigate("/admin/reports?tab=members")}
              className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
              aria-label="Back to Members report"
              data-help="report-member-attendance-back"
            >
              <ArrowLeft className="w-4 h-4 text-foreground" />
            </button>
            <span data-help="report-member-attendance-export" className="inline-flex">
              <ExportButton formats={REPORT_FILE_FORMATS} onExport={handleExport} disabled={rows.length === 0} />
            </span>
          </>
        }
      />

      <div data-help="report-member-attendance-range">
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

      <div className="flex flex-wrap items-center gap-2">
        <Select value={classKey} onValueChange={setClassKey}>
          <SelectTrigger
            aria-label="Filter by class"
            data-help="report-member-attendance-class"
            className={cn(
              FORM_SELECT_TRIGGER_CLS, "h-9 w-full sm:w-auto sm:min-w-[200px] text-xs",
              classKey !== ALL_CLASSES && "border-accent bg-accent/5",
            )}
          >
            <SelectValue placeholder="All classes" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_CLASSES}>All classes</SelectItem>
            {classOptions.map((c) => <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div data-help="report-member-attendance-stats">
      <StatBar stats={[
        { label: "MEMBERS ATTENDED", value: totals.members.toLocaleString("id-ID") },
        { label: "TOTAL ATTENDANCE", value: totals.attended.toLocaleString("id-ID") },
        { label: "AVG PER MEMBER", value: totals.average.toFixed(1) },
        { label: "KIDS", value: totals.kids.toLocaleString("id-ID") },
      ]} />
      </div>

      <div data-help="report-member-attendance-table" className="bg-card rounded-xl overflow-hidden">
        {/* A failed read is the recovery box, never an empty list. */}
        {loadFailed(membersQuery, visitsQuery) ? (
          <AdminLoadFailed title="Couldn't load the attendance" queries={[membersQuery, visitsQuery]} safety={REPORT_LOAD_SAFETY} className="m-4" />
        ) : isLoading ? (
          <div>
            <div className="h-64 animate-pulse bg-card" />
            <AdminSlowLine className="p-4" />
          </div>
        ) : sortedRows.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">
            No member attended {classKey === ALL_CLASSES ? "a class" : classLabel} in the selected period.
          </p>
        ) : (
          <MemberAttendanceTableView
            rows={sortedRows}
            sortCol={sortCol}
            sortDir={sortDir}
            onSort={handleSort}
            formatDate={formatDate}
          />
        )}
      </div>
    </div>
  );
}
