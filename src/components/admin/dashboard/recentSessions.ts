import { isEmptySession, sessionHasEnded, type SessionRow } from "@/components/admin/reports/classes/classSessionsData";
import { presetRange } from "@/lib/reportPeriod";

/** The report period the Dashboard sessions card covers, so its Full report link opens the same days. */
export const RECENT_SESSION_PRESET = "last_7_days" as const;
/** Rows the card lists before "+N more", like its neighbouring cards. */
export const RECENT_SESSION_ROWS = 6;

/** Today and the 6 days before it, Jakarta dates: the report's *Last 7 Days*. */
export function recentSessionsRange(today: string): { from: string; to: string } {
  const { from, to } = presetRange(RECENT_SESSION_PRESET, today);
  return { from: from!, to: to! };
}

/**
 * The sessions the card lists: ended ones only (today's once their end time has passed), without
 * the ones the Per Session Report hides by default (nobody attended, nothing to check in), newest first.
 */
export function recentSessionRows(rows: SessionRow[], today: string, nowMinutes: number): SessionRow[] {
  return rows
    .filter((s) => sessionHasEnded(s.bookingDate, s.endTime, today, nowMinutes) && !isEmptySession(s))
    .sort((a, b) => b.bookingDate.localeCompare(a.bookingDate) || b.startTime.localeCompare(a.startTime));
}
