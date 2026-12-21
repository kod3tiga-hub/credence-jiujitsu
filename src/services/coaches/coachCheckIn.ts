import { supabase } from "@/integrations/supabase/client";
import { isOffline, offlineMessage } from "@/lib/offline";
import { answerLost } from "@/lib/recoveryHelp";
import { reportActionDone, reportActionFailure } from "@/lib/failureLog";

/**
 * A coach's own check-in and check-out through the `coach_check_in` /
 * `coach_check_out` RPCs - the only way in.
 *
 * What each result says is only what is true:
 * - success - the attendance row is in the database. `recovered`: the answer was lost on the way
 *   back (or Try again found it already done), and reading the row again showed it had landed.
 * - failure - `error` is the sentence to show: a rule's own wording, the offline refusal, or that
 *   it didn't go through. Unless `unclear`, nothing changed. `unclear`: the answer was lost and
 *   so was the read that would have told - nothing may be promised either way.
 * A failure that is not a rule or offline refusal is recorded in the failure log, once per session
 * until a try ends done.
 */

export type CoachCheckInResult =
  | { success: true; status: "on_time" | "late" | null; recovered?: boolean; error?: never; unclear?: never }
  | { success: false; error: string; unclear?: boolean };

export type CoachCheckOutResult =
  | { success: true; recovered?: boolean; error?: never; unclear?: never }
  | { success: false; error: string; unclear?: boolean };

export const CHECK_IN_NOT_SENT = "Your check-in didn't go through.";
export const CHECK_IN_UNCLEAR = "We couldn't confirm whether your check-in went through.";
export const CHECK_OUT_NOT_SENT = "Your check-out didn't go through.";
export const CHECK_OUT_UNCLEAR = "We couldn't confirm whether your check-out went through.";

const ALREADY_CHECKED_IN = "You already checked in for this session.";
const ALREADY_CHECKED_OUT = "You already checked out of this session.";

/**
 * The sentences `coach_check_in`, `coach_check_out` and the shared `coach_session_window` raise.
 * Shown as they are; anything else is "didn't go through". "Already checked in / out" is not a refusal
 * - it means Try again found the work done.
 */
export const SERVER_COACH_ATTENDANCE_MESSAGES = [
  "Only an active coach can check in.",
  "Only an active coach can check out.",
  "That class session does not exist.",
  "That class is cancelled.",
  "That session does not run on this date.",
  "That session is cancelled for this date.",
  "You are not assigned to teach this session.",
  "That session has no scheduled time.",
  "Check-in opens 30 minutes before the session starts.",
  "Check-in closed when the session ended.",
  "That photo does not belong to you.",
  ALREADY_CHECKED_IN,
  "That check-in does not exist.",
  "That check-in belongs to another coach.",
  ALREADY_CHECKED_OUT,
  "Check-out closed one hour after the session ended.",
] as const;

type DbError = { message?: string; code?: string };

const ruleMessage = (error: DbError) =>
  error.message && (SERVER_COACH_ATTENDANCE_MESSAGES as readonly string[]).includes(error.message) ? error.message : null;
const statusOf = (s: unknown) => (s === "late" ? "late" : s === "on_time" ? "on_time" : null);

export async function coachCheckIn(coachId: string, session: { scheduleId: string; date: string }): Promise<CoachCheckInResult> {
  if (isOffline()) return { success: false, error: offlineMessage("check-in") };
  const target = `${session.scheduleId}|${session.date}`;
  const { data, error } = await supabase.rpc("coach_check_in", { p_schedule_id: session.scheduleId, p_session_date: session.date });
  if (!error) {
    reportActionDone("coach.check-in", target);
    return { success: true, status: (data as { check_in_status?: string } | null)?.check_in_status === "late" ? "late" : "on_time" };
  }

  // Any failure reads the row: a lost answer may have landed, and Try again after one that had
  // can be refused by the time window first - coach_check_in tests it before "already checked in".
  const rule = ruleMessage(error);
  const { data: row, error: readError } = await supabase
    .from("coach_session_attendance")
    .select("check_in_status")
    .eq("coach_id", coachId)
    .eq("schedule_id", session.scheduleId)
    .eq("session_date", session.date)
    .limit(1)
    .maybeSingle();
  if ((!readError && row) || rule === ALREADY_CHECKED_IN) reportActionDone("coach.check-in", target);
  if (!readError && row) return { success: true, status: statusOf(row.check_in_status), recovered: true };
  if (rule === ALREADY_CHECKED_IN) return { success: true, status: null, recovered: true };
  if (rule) return { success: false, error: rule };
  reportActionFailure("coach.check-in", target, error);
  if (readError && answerLost(error)) return { success: false, error: CHECK_IN_UNCLEAR, unclear: true };
  return { success: false, error: CHECK_IN_NOT_SENT };
}

export async function coachCheckOut(attendanceId: string): Promise<CoachCheckOutResult> {
  if (isOffline()) return { success: false, error: offlineMessage("check-out") };
  const { error } = await supabase.rpc("coach_check_out", { p_attendance_id: attendanceId });
  const done = () => reportActionDone("coach.check-out", attendanceId);
  const failed = () => reportActionFailure("coach.check-out", attendanceId, error);
  if (!error) {
    done();
    return { success: true };
  }

  const rule = ruleMessage(error);
  if (rule === ALREADY_CHECKED_OUT) {
    done();
    return { success: true, recovered: true };
  }
  if (rule) return { success: false, error: rule };
  if (!answerLost(error)) {
    failed();
    return { success: false, error: CHECK_OUT_NOT_SENT };
  }

  const { data: row, error: readError } = await supabase
    .from("coach_session_attendance")
    .select("checked_out_at")
    .eq("id", attendanceId)
    .maybeSingle();
  // No row at all (the read worked but found nothing) is not "still checked in" either: unclear.
  if (readError || !row || !row.checked_out_at) failed();
  if (readError || !row) return { success: false, error: CHECK_OUT_UNCLEAR, unclear: true };
  if (!row.checked_out_at) return { success: false, error: CHECK_OUT_NOT_SENT };
  done();
  return { success: true, recovered: true };
}
