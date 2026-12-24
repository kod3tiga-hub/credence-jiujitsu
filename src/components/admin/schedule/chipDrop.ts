/**
 * The chip bar as a drag source.
 *
 * The class and coach chips above the grid filter on a click and set on a drag. Dropping a coach
 * chip on a card changes who teaches it: This Week = that date only, saved at once with Undo;
 * Every Week = the weekly slot, staged with the moves and saved with Save. A guest chip (This Week
 * only) makes the session an announced Class Takeover; an academy coach on a takeover removes it.
 * A class chip on a card changes its class while nobody is booked; any chip on an
 * empty slot opens the Add form with the slot and the chip filled in.
 *
 * Pure: the page decides here, then counts bookings and writes (`useChipDrop`).
 */
import { DAYS_CONFIG } from "./schedule-utils";
import { PAST_DATE_READ_ONLY } from "./scheduleDeleteCopy";
import { sessionTiming } from "@/lib/sessionTiming";
import {
  MOVE_TIME_PASSED, canDragInWeek, timeTakenMessage, type MoveTarget, type MovingSession, type Occupant,
} from "./thisWeekMove";
import { guestCoachKey } from "@/services/schedule/guestCoaches";
import type { ScheduleSlot } from "./scheduleTypes";

export type ChipKind = "class" | "coach" | "guest";

export interface DragChip {
  kind: ChipKind;
  id: string;
  name: string;
}

/** A chip's drag id: `chip:coach:<id>`. A card's drop id: `card:` + the card's own drag id. */
export const CHIP_PREFIX = "chip:";
export const CARD_DROP_PREFIX = "card:";

export const chipDragId = (kind: ChipKind, id: string) => `${CHIP_PREFIX}${kind}:${id}`;

export function parseChipId(dragId: string): { kind: ChipKind; id: string } | null {
  if (!dragId.startsWith(CHIP_PREFIX)) return null;
  const rest = dragId.slice(CHIP_PREFIX.length);
  const at = rest.indexOf(":");
  const kind = rest.slice(0, at) as ChipKind;
  if (at < 0 || !["class", "coach", "guest"].includes(kind)) return null;
  return { kind, id: rest.slice(at + 1) };
}

export const cardDropId = (cardDragId: string) => `${CARD_DROP_PREFIX}${cardDragId}`;

/** The card's own drag id (a slot id, or `special-<row id>`), or null for any other drop target. */
export const parseCardDropId = (dropId: string) =>
  dropId.startsWith(CARD_DROP_PREFIX) ? dropId.slice(CARD_DROP_PREFIX.length) : null;

export type ChipDropPlan =
  | { kind: "none" }
  | { kind: "refused"; message: string }
  /** This Week: that date's coach becomes this academy coach alone; a guest takeover goes with it. */
  | { kind: "coach"; removeTakeover: boolean }
  /** This Week: a Class Takeover by this guest. */
  | { kind: "guest"; newTakeover: boolean }
  /** Every Week: the weekly slot's coach, staged with the moves. */
  | { kind: "stage_coach" }
  /** This Week: that date's class, once the session is known to have no live booking. */
  | { kind: "class" }
  /** Every Week: the weekly slot's class, staged once it has no upcoming live booking. */
  | { kind: "stage_class" }
  /** An empty slot: the Add form opens with it and the chip filled in. */
  | { kind: "add" };

// Wording

export const CHIP_ON_CANCELLED = "This session is cancelled for this date. Restore it first.";
export const GUEST_ON_ONE_DATE =
  "A class takeover is for a weekly class or a special class. Edit this class to change its coach.";
export const TAKEOVER_ADMIN_ONLY = "Only an admin can remove a class takeover.";
export const GUEST_EVERY_WEEK = "Guest coaches are for one date. Switch to This Week to set a takeover.";
export const TAKEOVER_REMOVED_NOTE = "The takeover and its announcement were removed.";
export const CLASS_COUNT_FAILED =
  "We couldn't check this session's bookings, so the class was not changed. Try again in a moment.";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

// Also raised by the database (migration *_class_change_refusals).
export const CLASS_ON_SPECIAL = "This is a special class. Edit it to change the class.";
/** This Week: a booked session keeps its class (a booking keeps its own `class_id`). */
export const classChangeBookedMessage = (count: number) =>
  `${plural(count, "member")} booked this session. Cancel this date or pick another session.`;
/** Every Week: a slot with an upcoming live booking keeps its class. */
export const slotClassChangeBookedMessage = (count: number) =>
  `${plural(count, "upcoming booking")} on this slot. Cancel them or add the class in another slot.`;

/** Every Week: a chip dropped on a time that already has a class, beside its card. */
export const templateTimeTakenMessage = (time: string, name: string) =>
  `${time} already has ${name}. Drop the chip on its card, or pick an empty time.`;
const dayLabel = (dow: number) => DAYS_CONFIG.find((d) => d.dow === dow)?.label ?? "";

/** The confirm before a booked session gets another coach. `null` = the count could not be read. */
export const COACH_CONFIRM_TITLE = "CHANGE THE COACH";
export const COACH_CONFIRM_BUTTON = "Change";
export const coachConfirmMessage = (count: number | null) =>
  count === null
    ? "Members booked on this session will be told the new coach."
    : `${plural(count, "member")} will be told the new coach.`;

/** A new takeover is announced to every member; the confirm says so when the session is booked. */
export const TAKEOVER_CONFIRM_TITLE = "CLASS TAKEOVER";
export const TAKEOVER_CONFIRM_BUTTON = "Announce";
export const takeoverConfirmMessage = (count: number | null) =>
  `${count === null ? "Members have" : `${plural(count, "member")} ${count === 1 ? "has" : "have"}`} booked this session. The takeover is announced to every member.`;

/** The Undo toast: "Coach Ari teaches Adults Gi on WED 19:00". */
export const coachSetToast = (coach: string, name: string, dow: number, time: string) =>
  `${coach} teaches ${name} on ${dayLabel(dow)} ${time}`;

/** "Prof. Rafael takes over Adults Gi on WED 19:00". */
export const takeoverToast = (guest: string, name: string, dow: number, time: string) =>
  `${guest} takes over ${name} on ${dayLabel(dow)} ${time}`;

/** "Adults Gi on FRI 18:00 is now No-Gi". */
export const classSetToast = (className: string, name: string, dow: number, time: string) =>
  `${name} on ${dayLabel(dow)} ${time} is now ${className}`;

export const chipDropFailedTitle = (name: string) => `Couldn't change ${name}`;

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** Whether the card is under a guest takeover (a special class on a weekly session, naming a guest). */
export const isGuestTakeover = (moving: Pick<MovingSession, "kind" | "special">) =>
  moving.kind === "weekly" && !!moving.special && guestCoachKey(moving.special.coach_display) !== "";

/** A chip dropped on a This Week card (`moving` = the card, resolved as for a drag). */
export function planWeekChipDrop(
  chip: DragChip,
  moving: MovingSession,
  opts: { todayIso: string; nowHHMM: string; isAdmin: boolean },
): ChipDropPlan {
  if (chip.kind === "class") {
    if (moving.slot.class_id === chip.id) return { kind: "none" };
    // A special class or a takeover keeps its class: it is changed in its own form.
    if (moving.special) return { kind: "refused", message: CLASS_ON_SPECIAL };
    if (!canDragInWeek(moving.slot, moving.dateStr, opts.todayIso, opts.nowHHMM)) {
      return { kind: "refused", message: moving.slot.is_cancelled ? CHIP_ON_CANCELLED : PAST_DATE_READ_ONLY };
    }
    return { kind: "class" };
  }

  if (chip.kind === "coach") {
    const shownGuest = guestCoachKey(moving.special?.coach_display) !== "";
    if (!shownGuest && sameIds(moving.slot.coach_ids || [], [chip.id])) return { kind: "none" };
  } else if (moving.special && guestCoachKey(moving.special.coach_display) === guestCoachKey(chip.name)) {
    return { kind: "none" };
  }

  if (!canDragInWeek(moving.slot, moving.dateStr, opts.todayIso, opts.nowHHMM)) {
    return { kind: "refused", message: moving.slot.is_cancelled ? CHIP_ON_CANCELLED : PAST_DATE_READ_ONLY };
  }

  if (chip.kind === "guest") {
    if (moving.kind === "one_time" || moving.kind === "added") return { kind: "refused", message: GUEST_ON_ONE_DATE };
    return { kind: "guest", newTakeover: !moving.special };
  }

  const removeTakeover = isGuestTakeover(moving);
  if (removeTakeover && !opts.isAdmin) return { kind: "refused", message: TAKEOVER_ADMIN_ONLY };
  return { kind: "coach", removeTakeover };
}

/** A chip dropped on an Every Week card (`slot` = the slot as the grid shows it, pending moves applied). */
export function planTemplateChipDrop(chip: DragChip, slot: Pick<ScheduleSlot, "coach_ids" | "class_id">): ChipDropPlan {
  if (chip.kind === "guest") return { kind: "refused", message: GUEST_EVERY_WEEK };
  if (chip.kind === "class") return slot.class_id === chip.id ? { kind: "none" } : { kind: "stage_class" };
  if (sameIds(slot.coach_ids || [], [chip.id])) return { kind: "none" };
  return { kind: "stage_coach" };
}

/**
 * A chip dropped on an empty This Week slot: the move refusals hold before the form opens - a time
 * already behind us, a time that holds a live session (`occupants`, every session of the week).
 */
export function planWeekEmptySlotDrop(
  target: MoveTarget,
  occupants: Occupant[],
  todayIso: string,
  nowHHMM: string,
): ChipDropPlan {
  if (sessionTiming(target.dateStr, target.time, null, todayIso, nowHHMM) !== "upcoming") {
    return { kind: "refused", message: MOVE_TIME_PASSED };
  }
  if (occupants.length > 0) return { kind: "refused", message: timeTakenMessage(target.time, occupants[0].name) };
  return { kind: "add" };
}

/** A chip dropped on an empty Every Week slot. Guests are for one date. */
export function planTemplateEmptySlotDrop(chip: DragChip, time: string, occupants: Occupant[]): ChipDropPlan {
  if (chip.kind === "guest") return { kind: "refused", message: GUEST_EVERY_WEEK };
  if (occupants.length > 0) return { kind: "refused", message: templateTimeTakenMessage(time, occupants[0].name) };
  return { kind: "add" };
}
