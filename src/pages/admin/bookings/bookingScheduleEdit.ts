import { parseYmd } from "@/lib/format";
import type { SpecialClassRow } from "@/lib/specialClasses";
import type { ScheduleSlot } from "@/components/admin/schedule/scheduleTypes";
import { isCancelledOnDate } from "@/components/admin/schedule/schedule-utils";

/**
 * Which schedule row a Bookings session card stands for, so the card can be edited or removed with
 * the Schedule page's own form and actions.
 *
 * - `weekly`   - a weekly slot. `dateSlot` is how it runs on that date (that date's override folded
 *   in), `templateSlot` the weekly row itself.
 * - `one-time` - a class added for that date only (a one-time slot, bookable).
 * - `added`    - an old `added` override (shown, never bookable). Edited as an override.
 * - `special`  - a special class (a takeover or its own session): its own form.
 * - `none`     - nothing to edit (the slot was deleted; the card is history).
 */
export type SessionKind = "weekly" | "one-time" | "added" | "special" | "none";

export interface ResolvedSession {
  kind: SessionKind;
  dateSlot: ScheduleSlot | null;
  templateSlot: ScheduleSlot | null;
  special: SpecialClassRow | null;
}

export interface SessionRef {
  schedule_id: string | null;
  occurrence_date: string;
  override_id?: string | null;
}

const NONE: ResolvedSession = { kind: "none", dateSlot: null, templateSlot: null, special: null };

export function resolveSession({
  session, recurringSlots, weekSlots, oneTimeSlots, specialClasses,
}: {
  session: SessionRef;
  recurringSlots: ScheduleSlot[];
  /** The week's weekly slots with its overrides merged in (mergeWithOverrides). */
  weekSlots: ScheduleSlot[];
  oneTimeSlots: ScheduleSlot[];
  specialClasses: SpecialClassRow[];
}): ResolvedSession {
  const date = session.occurrence_date;

  if (session.override_id) {
    const added = weekSlots.find((slot) => slot.override_type === "added" && slot.override_id === session.override_id);
    return added ? { kind: "added", dateSlot: added, templateSlot: null, special: null } : NONE;
  }

  const scheduleId = session.schedule_id;
  if (!scheduleId) return NONE;

  const oneTime = oneTimeSlots.find((slot) => slot.id === scheduleId) ?? null;
  const templateSlot = recurringSlots.find((slot) => slot.id === scheduleId) ?? null;
  const dow = parseYmd(date).getDay();
  const dateSlot = oneTime
    ?? weekSlots.find((slot) => (slot.original_schedule_id ?? slot.id) === scheduleId && slot.day_of_week === dow)
    ?? templateSlot;

  const special = specialClasses.find((row) => row.schedule_id === scheduleId && row.session_date === date) ?? null;
  if (special) return { kind: "special", dateSlot, templateSlot, special };
  if (oneTime) return { kind: "one-time", dateSlot: oneTime, templateSlot: null, special: null };
  if (templateSlot) return { kind: "weekly", dateSlot, templateSlot, special: null };
  return NONE;
}

/**
 * Past dates are read-only: a session can be
 * changed until it starts. `startHHMM` is the session's start ("" = unknown → today counts as started).
 */
export function sessionHasStarted(dateYmd: string, startHHMM: string, todayYmd: string, nowHHMM: string): boolean {
  if (dateYmd < todayYmd) return true;
  if (dateYmd > todayYmd) return false;
  if (!startHHMM) return true;
  return nowHHMM >= startHHMM;
}

/** The start of a Bookings card's "HH:MM - HH:MM" time label. */
export const startOfClassTime = (classTime: string | null | undefined): string =>
  (classTime || "").split(" - ")[0]?.trim().slice(0, 5) || "";

/**
 * The session is cancelled for its date (a cancelling override, or a one-time class switched off):
 * the red calendar then offers **Restore this date** instead of cancelling it a second time.
 */
export function sessionIsCancelled(resolved: ResolvedSession): boolean {
  return (resolved.kind === "weekly" || resolved.kind === "one-time")
    && !!resolved.dateSlot && isCancelledOnDate(resolved.dateSlot);
}

/** What the red calendar may do for a session, and which choice to offer first. */
export function removeOptions(kind: SessionKind, isAdmin: boolean): { thisDate: boolean; everyWeek: boolean } {
  return {
    // Cancelling one date is an update or an override, which a moderator with the
    // Schedule grant may write. A special class is removed through its own dialog.
    // An old added override is deleted outright, so that one is admin only.
    thisDate: kind === "weekly" || kind === "one-time" || (kind === "added" && isAdmin),
    // Deleting the weekly slot is a DELETE - admin only, as everywhere.
    everyWeek: kind === "weekly" && isAdmin,
  };
}
