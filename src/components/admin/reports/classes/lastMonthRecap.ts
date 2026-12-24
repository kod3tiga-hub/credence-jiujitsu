import type { QueryClient } from "@tanstack/react-query";
import { comparisonPeriod, presetRange } from "@/lib/reportPeriod";
import { downloadReport, reportFileName } from "@/lib/reportExport";
import { fetchSessionPhotoCounts } from "@/services/sessionPhotos/sessionPhotos";
import { SESSION_PHOTOS_ROOT } from "@/hooks/useSessionPhotos";
import { fetchClassSessions, sortClassSessions } from "./classSessionsData";
import { fetchClassSessionAttendees } from "./classSessionAttendees";
import { buildPerSessionReportDocument, photoCountsBySession } from "./classReportExport";

const STALE_MS = 60_000;

/** Last month and the month before it, the periods the recap covers and compares with. */
export function lastMonthRecapPeriods(today: string) {
  const { from, to } = presetRange("last_month", today);
  const period = { from: from!, to: to! };
  return { period, comparison: comparisonPeriod("last_month", period)! };
}

/**
 * The monthly recap for the Direktur Utama in one click: the Per Session Report for last month as
 * Excel, the same document the report page downloads with its default view (no filters, empty
 * sessions hidden), compared with the month before.
 *
 * Reads through the same query keys as the report page, so a period already open there comes from
 * cache. `withPhotos` follows the Bookings grant, like the page's Photos column.
 */
export async function downloadLastMonthRecap(queryClient: QueryClient, today: string, withPhotos: boolean) {
  const { period, comparison } = lastMonthRecapPeriods(today);
  const [allSessions, previousSessions, rosters, rawPhotoCounts] = await Promise.all([
    queryClient.fetchQuery({
      queryKey: ["admin", "class-sessions", period.from, period.to],
      queryFn: () => fetchClassSessions(period.from, period.to),
      staleTime: STALE_MS,
    }),
    queryClient.fetchQuery({
      queryKey: ["admin", "class-sessions", comparison.from, comparison.to],
      queryFn: () => fetchClassSessions(comparison.from, comparison.to),
      staleTime: STALE_MS,
    }),
    queryClient.fetchQuery({
      queryKey: ["admin", "class-session-attendees", period.from, period.to],
      queryFn: () => fetchClassSessionAttendees(period.from, period.to),
      staleTime: STALE_MS,
    }),
    withPhotos
      ? queryClient.fetchQuery({
          queryKey: [SESSION_PHOTOS_ROOT, "counts", period.from, period.to],
          queryFn: () => fetchSessionPhotoCounts(period.from, period.to),
          staleTime: 30_000,
        })
      : Promise.resolve(undefined),
  ]);

  // The page's default order: by date, oldest first.
  const sessions = sortClassSessions(allSessions, "date", "asc");
  await downloadReport(
    buildPerSessionReportDocument({
      sessions,
      previousSessions,
      period,
      comparedWith: comparison,
      filters: [],
      showEmpty: false,
      attendees: rosters.attended,
      photoCounts: withPhotos ? photoCountsBySession(sessions, rawPhotoCounts) : null,
    }),
    "xlsx",
    reportFileName("per-session-report", period, "xlsx"),
  );
}
