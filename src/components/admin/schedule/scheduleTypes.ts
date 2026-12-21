import type { ScheduleSlot, ScheduleOverride, TrainingFormat } from "./schedule-utils";

export type { ScheduleSlot, ScheduleOverride, TrainingFormat };

/** Editing mode: recurring weekly template vs. a specific week's overrides. */
export type ScheduleMode = "template" | "week";

/**
 * What the Special Class form is opened with. `kind` is decided by where the admin
 * came from: an empty cell makes a session of its own, an existing class card takes
 * that session over (see src/lib/specialClasses.ts).
 */
export interface SpecialClassFormContext {
  /** Set when editing an existing special class. */
  id?: string | null;
  kind: "session" | "takeover";
  sessionDate: string;
  /** The slot this special class sits on - the weekly one it takes over, or its own. */
  scheduleId?: string | null;
  /** The class the session runs as, for the Remove dialog's wording. */
  className?: string;
  /** takeover: what that session is, for the info strip. */
  takeoverInfo?: {
    className: string;
    startTime: string;
    endTime: string;
    coachName: string;
  };
  /** session: the slot fields, prefilled from the cell the admin clicked. */
  session?: {
    class_id: string;
    start_time: string;
    end_time: string;
    coach_ids: string[];
    room: string;
    training_format: string | null;
  };
  details?: {
    label?: string;
    title?: string;
    coach_display?: string;
    description?: string;
    highlights?: string[];
    price_label?: string;
    price_note?: string;
    poster_url?: string;
    /** any / adults / kids. */
    age_group?: string;
  };
  /** Past dates are read-only, as every other card in the grid is. */
  isPast?: boolean;
  /** Opened from the Recurring Template, where a cell has no date of its own. */
  fromTemplate?: boolean;
}

/** One day column in the currently-viewed week. */
export interface WeekDate {
  dow: number;
  dateStr: string;
  date: Date;
}

/** Pending drag-to-occupied-cell decision (replace vs add alongside). */
export interface ConflictInfo {
  slotId: string;
  existingSlotIds: string[];
  targetDow: number;
  targetTime: string;
}

/**
 * Pending delete confirmation + async upcoming-booking count.
 *
 * `removesOverride` - This Week mode, removing that week's override: nothing is
 * cancelled and `bookingCount` is the plain upcoming count. Otherwise the slot
 * row itself is deleted and `bookingCount` is what the delete will cancel
 * (count_cancellable_schedule_bookings). null = still counting; `countFailed` =
 * the count could not be read.
 */
export interface DeleteConfirm {
  slot: ScheduleSlot;
  bookingCount: number | null;
  removesOverride?: boolean;
  /** The week date a reset applies to (`removesOverride` only). */
  date?: string | null;
  countFailed?: boolean;
}

/** Pending move confirmation + async upcoming-booking count. */
export interface MoveConfirm {
  slot: ScheduleSlot;
  newDow: number;
  newTime: string;
  bookingCount: number | null;
}

export interface ClassOption {
  id: string;
  name: string;
  class_type: string;
  category: string | null;
  card_dot_color: string | null;
  card_border_color: string | null;
}

export interface CoachOption {
  id: string;
  full_name: string;
}
