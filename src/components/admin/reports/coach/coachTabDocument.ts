import type { ReportDocument, ReportPeriod } from "@/lib/reportExport";
import { coachInsights } from "@/components/admin/reports/reportInsights";
import { sortCoachAttendance, type CoachAttendanceRow, type CoachAttendanceSortCol, type CoachAttendanceSortDir } from "./coachAttendanceData";
import { buildCoachStats, filterClassRecords, sortCoachStats, type ClassRecord, type CoachMeta, type CoachSortCol, type CoachSortDir } from "./coachReportData";
import { coachAttendanceTable, coachAttendanceTotals, coachClassTotals, coachKpiList, coachPerformanceTable } from "./coachReportExport";

/** What `fetchCoachReport()` returns for a period. */
export type CoachReportData = { classes: ClassRecord[]; coaches: Record<string, CoachMeta> };

/** The Coach tab's filters and sorts when it opens: what Ask's download uses. */
export const COACH_TAB_DEFAULTS = {
  filterCoach: "all",
  filterType: "all",
  filterLevel: "all",
  filterStatus: "all",
  sortCol: "classes" as CoachSortCol,
  sortDir: "desc" as CoachSortDir,
  attSortCol: "assigned" as CoachAttendanceSortCol,
  attSortDir: "desc" as CoachAttendanceSortDir,
};

export type CoachTabOptions = typeof COACH_TAB_DEFAULTS;

/** The filters a Coach report has narrowed to, for the file header (leaves out "All …"). */
export function coachFilterList(o: Pick<CoachTabOptions, "filterCoach" | "filterType" | "filterLevel" | "filterStatus">, coaches: Record<string, CoachMeta>) {
  const out: { label: string; value: string }[] = [];
  if (o.filterCoach !== "all") out.push({ label: "Coach", value: coaches[o.filterCoach]?.name ?? o.filterCoach });
  if (o.filterType !== "all") out.push({ label: "Class", value: o.filterType });
  if (o.filterLevel !== "all") out.push({ label: "Level", value: o.filterLevel });
  if (o.filterStatus !== "all") out.push({ label: "Status", value: o.filterStatus });
  return out;
}

/**
 * Reports → Coach's **Download** file: the tab's Download and Ask's "download laporan
 * coach …" both build it here. `previous` / `previousAttendance` are the comparison period's data;
 * the ▲▼ bases are left out until both have loaded, as on the tab.
 */
export function coachTabDocument(input: {
  report: CoachReportData;
  attendance: CoachAttendanceRow[];
  previous: CoachReportData | null;
  previousAttendance: CoachAttendanceRow[] | null;
  period: ReportPeriod;
  comparison: (ReportPeriod & { label: string }) | null;
  options?: CoachTabOptions;
}): ReportDocument {
  const o = input.options ?? COACH_TAB_DEFAULTS;
  const { report, attendance, comparison } = input;
  const filters = { filterCoach: o.filterCoach, filterType: o.filterType, filterLevel: o.filterLevel, filterStatus: o.filterStatus };
  const filtered = filterClassRecords(report.classes, filters);
  const stats = buildCoachStats(filtered, o.filterCoach, report.coaches);
  const current = coachClassTotals(filtered);
  const previous = comparison && input.previous ? coachClassTotals(filterClassRecords(input.previous.classes, filters)) : null;
  const curAttendance = coachAttendanceTotals(attendance);
  const prevAttendance = comparison && input.previousAttendance ? coachAttendanceTotals(input.previousAttendance) : null;
  const activeCoaches = Object.values(report.coaches).filter((c) => c.isActive).length;
  return {
    title: "Coach Report",
    period: input.period,
    comparedWith: comparison,
    filters: coachFilterList(filters, report.coaches),
    kpis: coachKpiList(
      { classes: current, attendance: curAttendance, activeCoaches },
      previous && prevAttendance ? { classes: previous, attendance: prevAttendance } : null,
    ),
    insights: coachInsights({ stats, attendance, current, previous, compareLabel: comparison?.label }),
    tables: [
      coachPerformanceTable(sortCoachStats(stats, o.sortCol, o.sortDir)),
      coachAttendanceTable(sortCoachAttendance(attendance, o.attSortCol, o.attSortDir)),
    ],
  };
}
