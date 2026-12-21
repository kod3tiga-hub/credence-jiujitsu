import { RecoveryBox } from "@/components/shared/RecoveryBox";
import { TYPE } from "@/components/portal/PortalUI";
import { mediumDate } from "@/lib/portalFormat";
import { cn } from "@/lib/utils";

/**
 * The recovery message of a coach check-in or check-out that failed. It stays inside the Check In / Check Out dialog - never a fading toast -
 * with Try again and WhatsApp the academy naming the class and date, so an admin can record it.
 * No rule changes: the sentence says honestly that an admin's record carries the time the
 * admin records it. Every other sentence is only what `coachCheckIn` / `coachCheckOut` know.
 */

export type AttendanceAction = "check-in" | "check-out";

/** A failed check-in / check-out as the dialog keeps it: the service's sentence and whether the outcome is unknown. */
export interface AttendanceFailure {
  error: string;
  unclear: boolean;
}

/** Refusals that say nothing about whether the coach is checked in - no "still checked in" after them. */
const STATE_UNKNOWN = ["That check-in does not exist.", "That check-in belongs to another coach."];

export function attendanceFailureMessage(action: AttendanceAction, error: string, unclear: boolean): { title: string; safety: string; adminLine: string } {
  const checkIn = action === "check-in";
  const adminLine = checkIn
    ? "Can't get through? WhatsApp the academy right away so an admin can check you in — the time recorded is when the admin records it, not when you arrived."
    : "Can't get through? WhatsApp the academy right away so an admin can check you out — the time recorded is when the admin records it, not when you left.";
  if (unclear)
    return {
      title: checkIn ? "We couldn't confirm your check-in" : "We couldn't confirm your check-out",
      safety: `The connection dropped before the answer came back. Trying again is safe — if you're already checked ${checkIn ? "in" : "out"}, this will say so.`,
      adminLine,
    };
  return {
    title: error,
    safety: checkIn ? "You're not checked in — nothing was changed." : STATE_UNKNOWN.includes(error) ? "Nothing was changed." : "You're still checked in — nothing was changed.",
    adminLine,
  };
}

export function AttendanceFailureBox({ action, error, unclear, session, onRetry }: AttendanceFailure & {
  action: AttendanceAction;
  session: { name: string; date: string; start: string; end: string };
  onRetry: () => unknown;
}) {
  const { title, safety, adminLine } = attendanceFailureMessage(action, error, unclear);
  return (
    <RecoveryBox
      surface="portal"
      kind="action"
      title={title}
      safety={safety}
      details={<p className={cn(TYPE.secondary, "m-0 text-portal-sub")}>{adminLine}</p>}
      help={{
        problem: action === "check-in" ? "I couldn't check in for my class in the app" : "I couldn't check out of my class in the app",
        page: action === "check-in" ? "Check In" : "Check Out",
        classTitle: session.name,
        date: `${mediumDate(session.date)}, ${session.start}–${session.end}`,
      }}
      onRetry={onRetry}
    />
  );
}
