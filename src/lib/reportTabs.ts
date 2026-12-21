/**
 * The five Reports tabs, in display order. The tab bar on /admin/reports and the Reports
 * sub-menu in the sidebar both read this list, so the two always carry the same names in
 * the same order.
 */
export type ReportTab = "overview" | "classes" | "members" | "revenue" | "coach";

export interface ReportTabDef {
  value: ReportTab;
  /** Tab and sidebar label. */
  label: string;
  /** Last breadcrumb segment: ADMIN · REPORTS · <heading>. */
  heading: string;
}

export const REPORT_TAB_LIST: readonly ReportTabDef[] = [
  { value: "overview", label: "Overview", heading: "OVERVIEW" },
  { value: "classes", label: "Class", heading: "CLASS" },
  { value: "members", label: "Member", heading: "MEMBER" },
  { value: "revenue", label: "Revenue", heading: "REVENUE" },
  { value: "coach", label: "Coach", heading: "COACH" },
];

export const DEFAULT_REPORT_TAB: ReportTab = "overview";

/** Each tab's Download file name part (`reportFileName`), shared by the tab and Ask's download. */
export const REPORT_FILE_SLUG: Record<ReportTab, string> = {
  overview: "monthly-report",
  classes: "class-report",
  members: "members-report",
  revenue: "revenue-report",
  coach: "coach-report",
};

export const reportTabHref = (tab: ReportTab) => `/admin/reports?tab=${tab}`;

/** `?tab=` value → a known tab, falling back to Overview for a missing or unknown one. */
export function parseReportTab(raw: string | null): ReportTab {
  return REPORT_TAB_LIST.some((t) => t.value === raw) ? (raw as ReportTab) : DEFAULT_REPORT_TAB;
}
