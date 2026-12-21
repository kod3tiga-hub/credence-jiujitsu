import type { ReportDocument, ReportPeriod } from "@/lib/reportExport";
import { classInsights } from "@/components/admin/reports/reportInsights";
import { buildClassReportDocument, classFilterList } from "./classReportExport";
import { filterClassSessions, sortClassSessions, type SessionRow, type SessionSortCol, type SessionSortDir } from "./classSessionsData";

/** The Class tab's filters and sort when it opens: what Ask's download uses. */
export const CLASS_TAB_DEFAULTS = {
  filterClass: "all",
  filterCoach: "all",
  filterLevel: "all",
  sortCol: "date" as SessionSortCol,
  sortDir: "asc" as SessionSortDir,
};

export type ClassTabOptions = typeof CLASS_TAB_DEFAULTS;

/**
 * Reports → Class's **Download** file, from the tab's data and its filters. The tab's
 * Download and Ask's "download laporan kelas …" both build it here, so the two files are the same
 * document for the same period. `all` / `previousAll` are every session of the period and of the
 * comparison period, before the filters.
 */
export function classTabDocument(input: {
  all: SessionRow[];
  previousAll: SessionRow[] | null;
  period: ReportPeriod;
  comparison: (ReportPeriod & { label: string }) | null;
  options?: ClassTabOptions;
}): ReportDocument {
  const o = input.options ?? CLASS_TAB_DEFAULTS;
  const filters = { filterClass: o.filterClass, filterCoach: o.filterCoach, filterLevel: o.filterLevel };
  const sessions = sortClassSessions(filterClassSessions(input.all, filters), o.sortCol, o.sortDir);
  const previousSessions = input.comparison && input.previousAll ? filterClassSessions(input.previousAll, filters) : null;
  return buildClassReportDocument({
    sessions,
    previousSessions,
    period: input.period,
    comparedWith: input.comparison,
    filters: classFilterList(filters),
    insights: classInsights(sessions, previousSessions, input.comparison?.label),
  });
}
