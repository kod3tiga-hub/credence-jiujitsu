/**
 * Where a session stands against the clock: still to come, running, or over.
 *
 * Shown as a chip on the admin Schedule Manager (This Week) and Bookings cards, so a
 * session that has started is never mistaken for one that was cancelled. A session is read-only
 * from its start, so `started` here is the same moment the edit actions disappear and check-in
 * opens.
 *
 * Times are "HH:MM" (longer strings are cut to five characters); dates are "YYYY-MM-DD".
 */
export type SessionTiming = "upcoming" | "in_progress" | "ended";

export function sessionTiming(
  dateYmd: string,
  startTime: string | null | undefined,
  endTime: string | null | undefined,
  todayYmd: string,
  nowHHMM: string,
): SessionTiming {
  if (dateYmd < todayYmd) return "ended";
  if (dateYmd > todayYmd) return "upcoming";
  const start = (startTime || "").slice(0, 5);
  const end = (endTime || "").slice(0, 5);
  // An unknown start is not shown as started: nothing on the card says when it runs.
  if (!start || nowHHMM < start) return "upcoming";
  if (end && nowHHMM >= end) return "ended";
  return "in_progress";
}

export const sessionHasStartedAt = (timing: SessionTiming) => timing !== "upcoming";

/** The chip's wording; an upcoming session carries no chip. */
export const SESSION_TIMING_LABEL: Record<Exclude<SessionTiming, "upcoming">, string> = {
  in_progress: "In progress",
  ended: "Ended",
};
