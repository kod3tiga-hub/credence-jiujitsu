import type { QueryClient } from "@tanstack/react-query";
import type { ReportDocument } from "@/lib/reportExport";
import { comparisonPeriod, presetRange, type ComparisonPeriod } from "@/lib/reportPeriod";
import { canAccessAdminPath } from "@/lib/adminAccess";
import { reportTabHref, type ReportTab } from "@/lib/reportTabs";
import type { ReportRangePreset } from "@/types/report";
import { addDays, formatYmd, parseYmd } from "@/lib/format";
import { fetchActiveClasses } from "@/hooks/useContent";
import { PACKAGE_REQUESTS_KEY } from "@/hooks/usePackageRequests";
import { fetchPackageRequests } from "@/services/memberships/packageRequestService";
import { fetchSizeGuide } from "@/components/merch/SizeGuideDialog";
import { PAYMENTS_PATH } from "@/components/admin/reports/usePendingPayments";
import { fetchClassSessions } from "@/components/admin/reports/classes/classSessionsData";
import { classTabDocument } from "@/components/admin/reports/classes/classTabDocument";
import { fetchCoachReport } from "@/components/admin/reports/coach/coachReportData";
import { fetchCoachAttendance } from "@/components/admin/reports/coach/coachAttendanceData";
import { coachTabDocument } from "@/components/admin/reports/coach/coachTabDocument";
import {
  fetchAttendanceCounts,
  fetchBookedMemberIds,
  fetchClassBookings,
  fetchLastCheckIns,
  fetchMembersReportData,
  MEMBERS_REPORT_QUERY,
} from "@/components/admin/reports/members/membersReportData";
import { lastCheckInsQuery, lastCheckInsSince } from "@/components/admin/reports/members/membersNotTraining";
import { membersChartGranularity, membersTabDocument } from "@/components/admin/reports/members/membersTabDocument";
import { fetchPaymentLedger, fetchPendingPayments, REVENUE_DATA_QUERY } from "@/components/admin/reports/revenue/paymentLedgerData";
import { revenueTabDocument } from "@/components/admin/reports/revenue/revenueTabDocument";
import { OVERVIEW_WINDOWS, overviewTabDocument } from "@/components/admin/reports/overview/overviewTabDocument";

/**
 * A Reports tab's Download file built away from its page: Ask's "download laporan
 * <tab> <period>" card. Every read goes through the tab's own query key and query function (so the
 * cache is shared and the numbers are the tab's), and the document comes from the tab's own builder
 * (`<tab>TabDocument.ts`) with the filters, sorts and windows the tab opens on. So the file is the one
 * the tab's Download gives after opening `reportRange.url`.
 */

const PRESETS: ReportRangePreset[] = ["day", "yesterday", "last_7_days", "week", "last_week", "month", "last_month", "year"];

export interface ReportRange {
  preset: ReportRangePreset;
  from: string;
  to: string;
  comparison: ComparisonPeriod | null;
}

/**
 * The Reports period for a period Ask read: the preset with exactly those dates when there is one
 * (so the comparison is the preset's - "same days last month" for this month so far), else a custom
 * range. `said` (Ask's words for the period) picks between presets that share the dates, such as
 * Today and This Week on a Monday.
 */
export function reportRangeFor(period: { from: string; to: string; said?: string | null }, today: string): ReportRange {
  const matches = PRESETS.filter((p) => {
    const r = presetRange(p, today);
    return r.from === period.from && r.to === period.to;
  });
  const said = period.said ?? "";
  const byWord =
    (/year/.test(said) && matches.find((p) => p === "year")) ||
    (/month/.test(said) && matches.find((p) => p === "month" || p === "last_month")) ||
    (/7 days/.test(said) && matches.find((p) => p === "last_7_days")) ||
    (/week/.test(said) && matches.find((p) => p === "week" || p === "last_week"));
  const preset = byWord || matches[0] || "custom";
  const range = { from: period.from, to: period.to };
  return { preset, ...range, comparison: comparisonPeriod(preset, range) };
}

/** The tab on that period: the page where the same Download gives the same file. */
export function reportRangeUrl(tab: ReportTab, range: ReportRange): string {
  const params = new URLSearchParams({ reportRange: range.preset });
  if (range.preset === "custom") {
    params.set("reportFrom", range.from);
    params.set("reportTo", range.to);
  }
  return `${reportTabHref(tab)}&${params.toString()}`;
}

type Viewer = { isModerator: boolean; permissions?: string[] | null };

/** Builds the tab's Download document for `range`. Throws when a read fails (the card says so). */
export async function loadReportTabDocument(
  queryClient: QueryClient,
  tab: ReportTab,
  range: ReportRange,
  ctx: { today: string; viewer: Viewer },
): Promise<ReportDocument> {
  const { from, to, comparison } = range;
  const { today } = ctx;
  const q = <T,>(queryKey: readonly unknown[], queryFn: () => Promise<T>, staleTime = 60_000) =>
    queryClient.fetchQuery({ queryKey, queryFn, staleTime });
  const prev = <T,>(queryKey: (c: ComparisonPeriod) => readonly unknown[], queryFn: (c: ComparisonPeriod) => Promise<T>) =>
    comparison ? q(queryKey(comparison), () => queryFn(comparison)) : Promise.resolve(null);
  // Payments waiting and package requests are hidden (null) for a viewer who may not open Payments, as on the tab.
  const mayOpenPayments = canAccessAdminPath(PAYMENTS_PATH, ctx.viewer);
  const pending = () => (mayOpenPayments ? q(["admin", "pending-payments"], fetchPendingPayments) : Promise.resolve(null));
  const sessionsKey = (a: string, b: string) => ["admin", "class-sessions", a, b];
  const engagementKey = (a: string, b: string) => ["admin", "members-engagement", a, b];
  const members = () => q(MEMBERS_REPORT_QUERY.queryKey, fetchMembersReportData);
  const ledger = () => q(REVENUE_DATA_QUERY.queryKey, fetchPaymentLedger);
  const classes = () => q(["classes"], fetchActiveClasses, 5 * 60_000);

  switch (tab) {
    case "classes": {
      const [all, previousAll] = await Promise.all([
        q(sessionsKey(from, to), () => fetchClassSessions(from, to)),
        prev((c) => sessionsKey(c.from, c.to), (c) => fetchClassSessions(c.from, c.to)),
      ]);
      return classTabDocument({ all, previousAll, period: { from, to }, comparison });
    }
    case "coach": {
      const [report, attendance, previous, previousAttendance] = await Promise.all([
        q(["admin", "coach-reports", from, to], () => fetchCoachReport(from, to)),
        q(["admin", "coach-attendance-report", from, to], () => fetchCoachAttendance(from, to)),
        prev((c) => ["admin", "coach-reports", c.from, c.to], (c) => fetchCoachReport(c.from, c.to)),
        prev((c) => ["admin", "coach-attendance-report", c.from, c.to], (c) => fetchCoachAttendance(c.from, c.to)),
      ]);
      return coachTabDocument({ report, attendance, previous, previousAttendance, period: { from, to }, comparison });
    }
    case "revenue": {
      const [ledgerData, pendingRows, membersData] = await Promise.all([ledger(), pending(), members()]);
      return revenueTabDocument({ ledger: ledgerData, pending: pendingRows, members: membersData, from, to, comparison });
    }
    case "members": {
      // Last check-ins over the tab's 120-day look-back.
      const since = formatYmd(addDays(parseYmd(today), -120));
      const [data, classBookings, sizeGuide, classList, attendanceByUser, previousAttendance, lastCheckIns] = await Promise.all([
        members(),
        q(["admin", "members-report", "class-bookings"], fetchClassBookings),
        q(["size-guide"], fetchSizeGuide),
        classes(),
        q(engagementKey(from, to), () => fetchAttendanceCounts(from, to)),
        prev((c) => engagementKey(c.from, c.to), (c) => fetchAttendanceCounts(c.from, c.to)),
        q(["admin", "members-engagement", "last-check-in", since], () => fetchLastCheckIns(since)),
      ]);
      return membersTabDocument({
        data,
        classBookings,
        giGuide: sizeGuide?.gi ?? [],
        classes: classList,
        attendanceByUser,
        previousAttendance,
        lastCheckIns,
        from,
        to,
        comparison,
        today,
        chartGranularity: membersChartGranularity(range.preset, from, to),
      });
    }
    case "overview": {
      const checkInsQuery = lastCheckInsQuery(lastCheckInsSince(today, OVERVIEW_WINDOWS.notTraining));
      // A week of slack before the widest Not booked yet window (30 days), as on the tab.
      const bookedSince = formatYmd(addDays(parseYmd(today), -(30 + 7)));
      const [data, ledgerData, sessions, previousSessions, checkIns, previousCheckIns, lastCheckIns, pendingRows, requests, classList, bookedIds] =
        await Promise.all([
          members(),
          ledger(),
          q(sessionsKey(from, to), () => fetchClassSessions(from, to)),
          prev((c) => sessionsKey(c.from, c.to), (c) => fetchClassSessions(c.from, c.to)),
          q(engagementKey(from, to), () => fetchAttendanceCounts(from, to)),
          prev((c) => engagementKey(c.from, c.to), (c) => fetchAttendanceCounts(c.from, c.to)),
          q(checkInsQuery.queryKey, checkInsQuery.queryFn),
          pending(),
          mayOpenPayments ? q(PACKAGE_REQUESTS_KEY, () => fetchPackageRequests("pending"), 30_000) : Promise.resolve(null),
          classes(),
          q(["admin", "booked-members", bookedSince], () => fetchBookedMemberIds(bookedSince)),
        ]);
      return overviewTabDocument({
        members: data,
        ledger: ledgerData,
        sessions,
        previousSessions,
        checkIns,
        previousCheckIns,
        lastCheckIns,
        pending: pendingRows,
        // Oldest first, as usePackageRequestsWaiting() lists them.
        packageRequests: requests ? [...requests].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : null,
        classes: classList,
        bookedIds,
        from,
        to,
        period: { from, to },
        comparison,
        today,
      });
    }
  }
}
