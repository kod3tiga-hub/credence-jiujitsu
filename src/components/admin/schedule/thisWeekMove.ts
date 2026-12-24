/**
 * Dragging a card in This Week.
 *
 * A This Week drop changes that session on that date only - the weekly schedule is
 * untouched. Same day, new time: always allowed (bookings follow the session).
 * Another day: only while the session has no live booking. A time that already holds a
 * live session, a started session and a time already behind us are refused.
 *
 * Pure: the page decides here, then counts bookings and writes (`useThisWeekMove`).
 */
import { DAYS_CONFIG, addMinutes, formatTime, getDuration, makeCellId } from "./schedule-utils";
import { sessionTiming } from "@/lib/sessionTiming";
import type { SpecialClassRow } from "@/lib/specialClasses";
import type { ScheduleSlot } from "./scheduleTypes";
import { PAST_DATE_READ_ONLY } from "./scheduleDeleteCopy";

/**
 * What is being moved, and so which write moves it:
 * - `weekly`: a weekly slot on one date (`save_session_override`); `takeover` when a
 *   special class takes it over that date - the takeover moves with it.
 * - `one_time`: a class added for one date (`saveOneTimeClass`).
 * - `special_session`: a special class's own session (`save_special_class`).
 * - `added`: a legacy `added` override (`save_session_override`, `p_added_override_id`).
 */
export type MovingSessionKind = "weekly" | "one_time" | "special_session" | "added";

export interface MovingSession {
  kind: MovingSessionKind;
  /** The session as the grid shows it on its date (overrides merged in). */
  slot: ScheduleSlot;
  dateStr: string;
  /** The special class on this session, if any (a takeover, or the session's own). */
  special: SpecialClassRow | null;
  /** The name the card shows: the special's title, else the class. */
  name: string;
}

export interface MoveTarget {
  dow: number;
  time: string;
  dateStr: string;
}

/** A live session already at the target time (cancelled ones don't count). */
export interface Occupant {
  id: string;
  name: string;
}

/**
 * The live sessions at a cell, from every session of the week (a filter does not free a
 * time). A cancelled card does not block; a special class is named by its title.
 */
export function occupantsOf(
  slots: Pick<ScheduleSlot, "id" | "day_of_week" | "start_time" | "is_cancelled" | "class_name">[],
  cellId: string,
  titles: Map<string, string> = new Map(),
): Occupant[] {
  return slots
    .filter((slot) => !slot.is_cancelled && makeCellId(slot.day_of_week, formatTime(slot.start_time)) === cellId)
    .map((slot) => ({ id: slot.id, name: titles.get(slot.id) || slot.class_name }));
}

export type MovePlan =
  | { kind: "none" }
  | { kind: "refused"; message: string }
  | {
      kind: "move";
      sameDay: boolean;
      fromDate: string;
      toDate: string;
      toDow: number;
      toStart: string;
      toEnd: string;
    };

// Wording

export const MOVE_TIME_PASSED = "That time has already passed. Pick a later time.";
export const MOVE_PAST_MIDNIGHT = "The class would end after midnight. Pick an earlier time.";
export const TAKEOVER_STAYS_ON_ITS_DAY =
  "A class takeover moves within its own day. To hold it on another day, remove the takeover and add a Special Class there.";
export const MOVE_COUNT_FAILED =
  "We couldn't check this session's bookings, so it was not moved to another day. Try again in a moment.";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The target time already has a live session. */
export const timeTakenMessage = (time: string, name: string) =>
  `${time} already has ${name}. Cancel it for this date first, or pick another time.`;

/** Another day is refused while the session has live bookings. */
export const bookedOtherDayMessage = (count: number) =>
  `${plural(count, "member")} booked this session. Move it within the same day, or cancel this date.`;

/**
 * Undo of a move to another day by a sub-admin, who cannot delete: the class on the new day is
 * switched off with this reason (a switched-off one-date class needs one). Nobody is
 * booked on it, so nobody reads it; the Activity Log does.
 */
export const MOVE_UNDONE_REASON = "Move undone";

/** The confirm before a booked session gets a new time. `null` = the count could not be read. */
export const MOVE_CONFIRM_TITLE = "MOVE THIS SESSION";
export const MOVE_CONFIRM_BUTTON = "Move";
export const moveConfirmMessage = (count: number | null) =>
  count === null
    ? "Members booked on this session will be told the new time."
    : `${plural(count, "member")} will be told the new time.`;

const dayLabel = (dow: number) => DAYS_CONFIG.find((d) => d.dow === dow)?.label ?? "";

/** The Undo toast's title: "Adults Gi moved to WED 19:00". */
export const movedToast = (name: string, toDow: number, toStart: string) =>
  `${name} moved to ${dayLabel(toDow)} ${toStart}`;

export const moveFailedTitle = (name: string) => `Couldn't move ${name}`;

/** Undo of a move to another day, once members have booked the new date. */
export const undoRefusedMessage = (count: number | null) =>
  count === null
    ? "We couldn't check the bookings on the new day, so the move was kept. Reload the schedule and check both days."
    : `${plural(count, "member")} booked the class on its new day, so the move was kept. Cancel that date if it should not run.`;

/**
 * Undo from the history (Ctrl+Z) can come long after the change: once a time it
 * would touch is no longer ahead, the change is kept, as an edit there would be refused.
 */
export const UNDO_TOO_LATE = "That class has started, or its old time has passed, so the change was kept.";

export function undoTooLate(times: { date: string; start: string }[], todayIso: string, nowHHMM: string): boolean {
  return times.some(({ date, start }) => sessionTiming(date, start, null, todayIso, nowHHMM) !== "upcoming");
}

/**
 * A This Week card that can be picked up - not a cancelled one, not one that has
 * started or ended (read-only from its start, like every edit).
 */
export function canDragInWeek(
  slot: Pick<ScheduleSlot, "is_cancelled" | "start_time" | "end_time">,
  dateStr: string,
  todayIso: string,
  nowHHMM: string,
): boolean {
  if (slot.is_cancelled || !dateStr) return false;
  return sessionTiming(dateStr, formatTime(slot.start_time), formatTime(slot.end_time), todayIso, nowHHMM) === "upcoming";
}

/** Decides a This Week drop, before any booking is counted. */
export function planThisWeekMove(
  moving: MovingSession,
  target: MoveTarget,
  occupants: Occupant[],
  todayIso: string,
  nowHHMM: string,
): MovePlan {
  const fromStart = formatTime(moving.slot.start_time);
  const fromEnd = formatTime(moving.slot.end_time);
  if (target.dateStr === moving.dateStr && target.time === fromStart) return { kind: "none" };

  if (!canDragInWeek(moving.slot, moving.dateStr, todayIso, nowHHMM)) {
    return { kind: "refused", message: PAST_DATE_READ_ONLY };
  }
  if (sessionTiming(target.dateStr, target.time, null, todayIso, nowHHMM) !== "upcoming") {
    return { kind: "refused", message: MOVE_TIME_PASSED };
  }
  const others = occupants.filter((o) => o.id !== moving.slot.id);
  if (others.length > 0) {
    return { kind: "refused", message: timeTakenMessage(target.time, others[0].name) };
  }

  const toEnd = addMinutes(target.time, getDuration(fromStart, fromEnd));
  if (toEnd > "23:59") return { kind: "refused", message: MOVE_PAST_MIDNIGHT };

  const sameDay = target.dateStr === moving.dateStr;
  if (!sameDay && moving.kind === "weekly" && moving.special) {
    return { kind: "refused", message: TAKEOVER_STAYS_ON_ITS_DAY };
  }

  return {
    kind: "move",
    sameDay,
    fromDate: moving.dateStr,
    toDate: target.dateStr,
    toDow: target.dow,
    toStart: target.time,
    toEnd,
  };
}
