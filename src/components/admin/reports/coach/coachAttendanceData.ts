import { supabase } from "@/integrations/supabase/client";

/**
 * Coach attendance recap - shared by the Reports → Coach preview and
 * the `reports/coach/attendance` full-list page, following the report
 * preview → full-list pattern.
 *
 * Everything is aggregated server-side by `get_coach_attendance_metrics`, including
 * "Missed", which is never stored: an assigned session with no check-in once it ended.
 */

export interface CoachAttendanceRow {
  coach_id: string;
  coach_name: string;
  /** Whether the coach profile is linked to a login (only a linked coach can check in). */
  is_linked: boolean;
  assigned_sessions: number;
  attended: number;
  on_time: number;
  late: number;
  missed: number;
  hours_taught: number;
}

export type CoachAttendanceSortCol =
  | "coach" | "assigned" | "attended" | "on_time" | "late" | "missed" | "hours";
export type CoachAttendanceSortDir = "asc" | "desc";

export async function fetchCoachAttendance(from: string, to: string): Promise<CoachAttendanceRow[]> {
  const { data, error } = await supabase.rpc("get_coach_attendance_metrics", {
    p_from: from,
    p_to: to,
  });
  if (error) throw error;
  return ((data as any)?.rows ?? []) as CoachAttendanceRow[];
}

/** Share of assigned sessions the coach actually taught. */
export const attendanceRate = (row: CoachAttendanceRow): number =>
  row.assigned_sessions > 0 ? (row.attended / row.assigned_sessions) * 100 : 0;

export function sortCoachAttendance(
  rows: CoachAttendanceRow[],
  col: CoachAttendanceSortCol,
  dir: CoachAttendanceSortDir,
): CoachAttendanceRow[] {
  const sorted = [...rows].sort((a, b) => {
    switch (col) {
      case "coach":    return a.coach_name.localeCompare(b.coach_name);
      case "assigned": return a.assigned_sessions - b.assigned_sessions;
      case "attended": return a.attended - b.attended;
      case "on_time":  return a.on_time - b.on_time;
      case "late":     return a.late - b.late;
      case "missed":   return a.missed - b.missed;
      case "hours":    return a.hours_taught - b.hours_taught;
      default:         return 0;
    }
  });
  return dir === "asc" ? sorted : sorted.reverse();
}
