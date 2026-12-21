import { supabase } from "@/integrations/supabase/client";

/**
 * Staff check a coach in or out from Bookings: at the moment of the
 * click, with the coach's own On Time / Late rule. Check-in opens 30 minutes before the start
 * and, unlike the coach's own, stays open after the class. The SQL functions are the authority
 * (`admin_coach_check_in`, `admin_coach_check_out`).
 */

/** A failure carries the database's error as `cause`, for the panel's Copy details. */
type Result<T> = { success: true; data: T; cause?: never } | { success: false; error: string; cause: unknown };

/** The sentences those functions (and the shared session rules) raise. */
export const SERVER_ADMIN_COACH_MESSAGES = [
  "You do not have permission to check a coach in.",
  "You do not have permission to check a coach out.",
  "That coach does not exist.",
  "That coach is not active.",
  "That coach is not assigned to teach this session.",
  "That class session does not exist.",
  "That class is cancelled.",
  "That session does not run on this date.",
  "That session is cancelled for this date.",
  "That session has no scheduled time.",
  "Check-in opens 30 minutes before the session starts.",
  "That coach is already checked in for this session.",
  "That check-in does not exist.",
  "That coach is already checked out of this session.",
] as const;

const messageOf = (error: { message?: string } | null, fallback: string) =>
  error?.message && (SERVER_ADMIN_COACH_MESSAGES as readonly string[]).includes(error.message) ? error.message : fallback;

export async function adminCheckInCoach(coachId: string, scheduleId: string, sessionDate: string): Promise<Result<"on_time" | "late">> {
  const { data, error } = await supabase.rpc("admin_coach_check_in", { p_coach_id: coachId, p_schedule_id: scheduleId, p_session_date: sessionDate });
  if (error) return { success: false, error: messageOf(error, "The coach could not be checked in. Please try again."), cause: error };
  return { success: true, data: (data as { check_in_status?: string } | null)?.check_in_status === "late" ? "late" : "on_time" };
}

export async function adminCheckOutCoach(attendanceId: string): Promise<Result<null>> {
  const { error } = await supabase.rpc("admin_coach_check_out", { p_attendance_id: attendanceId });
  if (error) return { success: false, error: messageOf(error, "The coach could not be checked out. Please try again."), cause: error };
  return { success: true, data: null };
}
