import { sessionPath } from "@/lib/recordLinks";
import {
  getScheduleClassColor, SCHEDULE_LEGEND_CLASS_TYPES,
  resolveScheduleClassType, inferTrainingFormat, type TrainingFormat,
} from "@/lib/scheduleClassColors";

export interface ScheduleSlot {
  id: string;
  class_id: string;
  coach_id: string | null;
  /** All assigned coach IDs (includes coach_id as first element when present) */
  coach_ids: string[];
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_cancelled: boolean;
  is_recurring: boolean;
  /** Set on a one-time session - the single date it runs (a special class of its own). */
  specific_date?: string | null;
  room: string | null;
  class_name: string;
  class_type: string;
  /** Per-class card colors set in the Class Manager (hex). */
  card_dot_color?: string | null;
  card_border_color?: string | null;
  /** Slot-level Gi/No-Gi format (overrides the class's legacy class_type for display). */
  training_format?: TrainingFormat;
  /** Comma-separated display string for all coaches */
  coach_name: string;
  coach_names: string[];
  // Override-specific fields
  override_id?: string;
  override_type?: "modified" | "cancelled" | "added";
  original_schedule_id?: string;
}

export interface ScheduleOverride {
  id: string;
  schedule_id: string | null;
  override_date: string;
  class_id: string;
  coach_id: string | null;
  /** Additional coach IDs beyond the primary */
  extra_coach_ids?: string[];
  coach_ids?: string[];
  start_time: string;
  end_time: string;
  room: string | null;
  is_cancelled: boolean;
  override_type: string;
  training_format?: TrainingFormat;
  class_name?: string;
  class_type?: string;
  card_dot_color?: string | null;
  card_border_color?: string | null;
  coach_name?: string;
  coach_names?: string[];
}

export const DAYS_CONFIG = [
  { dow: 1, label: "MON", full: "Monday" },
  { dow: 2, label: "TUE", full: "Tuesday" },
  { dow: 3, label: "WED", full: "Wednesday" },
  { dow: 4, label: "THU", full: "Thursday" },
  { dow: 5, label: "FRI", full: "Friday" },
  { dow: 6, label: "SAT", full: "Saturday" },
  { dow: 0, label: "SUN", full: "Sunday" },
];

export {
  getScheduleClassColor, SCHEDULE_LEGEND_CLASS_TYPES,
  resolveScheduleClassType, inferTrainingFormat,
};
export type { TrainingFormat };

export const getClassColors = (classType: string): { bg: string; dot: string } => {
  const c = getScheduleClassColor(classType);
  return {
    bg: `${c.dotClass}/20 ${c.borderClass}/40`,
    dot: c.dotClass,
  };
};

export const formatTime = (t: string) => t.substring(0, 5);

export const getTodayDow = () => new Date().getDay();

export const parseCellId = (cellId: string): { dow: number; time: string } | null => {
  const match = cellId.match(/^cell-(\d+)-(.+)$/);
  if (!match) return null;
  return { dow: parseInt(match[1]), time: match[2] };
};

export const makeCellId = (dow: number, time: string) => `cell-${dow}-${time}`;

export const getDuration = (start: string, end: string) => {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  return (eh * 60 + em) - (sh * 60 + sm);
};

export const addMinutes = (time: string, mins: number) => {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + mins;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

/** A week override that cancels its session on that date. */
export const overrideCancels = (ov: Pick<ScheduleOverride, "override_type" | "is_cancelled"> | null | undefined) =>
  !!ov && (ov.override_type === "cancelled" || !!ov.is_cancelled);

/** A weekly slot as it runs on the override's date. */
function applyOverride(slot: ScheduleSlot, override: ScheduleOverride): ScheduleSlot {
  return {
    ...slot,
    coach_id: override.coach_id,
    coach_ids: override.coach_ids || (override.coach_id ? [override.coach_id] : []),
    start_time: override.start_time,
    end_time: override.end_time,
    room: override.room,
    is_cancelled: override.is_cancelled,
    training_format: override.training_format ?? slot.training_format,
    class_name: override.class_name || slot.class_name,
    class_type: override.class_type || slot.class_type,
    card_dot_color: override.card_dot_color ?? slot.card_dot_color,
    card_border_color: override.card_border_color ?? slot.card_border_color,
    coach_name: override.coach_name || slot.coach_name,
    coach_names: override.coach_names || (override.coach_name ? [override.coach_name] : slot.coach_names),
    override_id: override.id,
    override_type: override.override_type as any,
    original_schedule_id: slot.id,
  };
}

/**
 * Merge recurring schedule slots with overrides for a specific week. For each day in the week,
 * check if any override exists for that date + schedule_id.
 * - 'cancelled' overrides → the slot stays, as a cancelled card (`is_cancelled`, with the
 *   override's id) so the date can be restored from the grid.
 * - 'modified' overrides → replace slot details with override details
 * - 'added' overrides (schedule_id is null) → add as new slot
 */
export function mergeWithOverrides(
  recurringSlots: ScheduleSlot[],
  overrides: ScheduleOverride[],
  weekDates: { dow: number; dateStr: string }[]
): ScheduleSlot[] {
  const result: ScheduleSlot[] = [];
  const cancelledOnDate: ScheduleSlot[] = [];

  // Index overrides by schedule_id + date for fast lookup
  const overrideMap = new Map<string, ScheduleOverride>();
  const addedOverrides: ScheduleOverride[] = [];

  for (const ov of overrides) {
    if (ov.override_type === "added" || !ov.schedule_id) {
      addedOverrides.push(ov);
    } else {
      overrideMap.set(`${ov.schedule_id}-${ov.override_date}`, ov);
    }
  }

  // For each recurring slot, check each relevant day for overrides
  for (const slot of recurringSlots) {
    const dayInfo = weekDates.find((d) => d.dow === slot.day_of_week);
    if (!dayInfo) {
      result.push(slot);
      continue;
    }

    const key = `${slot.id}-${dayInfo.dateStr}`;
    const override = overrideMap.get(key);

    if (override) {
      if (overrideCancels(override)) {
        // A plain cancellation shows the weekly class as it would run; a changed
        // session that was then switched off keeps its change.
        const base = override.override_type === "cancelled" ? slot : applyOverride(slot, override);
        cancelledOnDate.push({
          ...base,
          is_cancelled: true,
          override_id: override.id,
          override_type: override.override_type as any,
          original_schedule_id: slot.id,
        });
        continue;
      }
      const targetOccupied = recurringSlots.some((other) => {
        if (other.id === slot.id || other.day_of_week !== slot.day_of_week) return false;
        const otherOverride = overrideMap.get(`${other.id}-${dayInfo.dateStr}`);
        if (overrideCancels(otherOverride)) return false;
        const otherStart = otherOverride?.start_time || other.start_time;
        return formatTime(otherStart) === formatTime(override.start_time);
      });
      if (targetOccupied) {
        result.push(slot);
        continue;
      }
      // Modified - merge override data
      result.push(applyOverride(slot, override));
    } else {
      result.push(slot);
    }
  }

  // Add "added" overrides as new slots
  for (const ov of addedOverrides) {
    const dayInfo = weekDates.find((d) => d.dateStr === ov.override_date);
    if (!dayInfo) continue;

    result.push({
      id: `override-${ov.id}`,
      class_id: ov.class_id,
      coach_id: ov.coach_id,
      coach_ids: ov.coach_ids || (ov.coach_id ? [ov.coach_id] : []),
      day_of_week: dayInfo.dow,
      start_time: ov.start_time,
      end_time: ov.end_time,
      is_cancelled: ov.is_cancelled,
      is_recurring: false,
      room: ov.room,
      training_format: ov.training_format ?? null,
      class_name: ov.class_name || "Added Class",
      class_type: ov.class_type || "Unknown",
      card_dot_color: ov.card_dot_color ?? null,
      card_border_color: ov.card_border_color ?? null,
      coach_name: ov.coach_name || "TBD",
      coach_names: ov.coach_names || (ov.coach_name ? [ov.coach_name] : ["TBD"]),
      override_id: ov.id,
      override_type: "added",
      original_schedule_id: undefined,
    });
  }

  // Defensive collision handling for legacy overrides created before occupied
  // destination validation existed. Prefer the unchanged recurring slot so a
  // bad moved/added override cannot render a duplicate class at the same time.
  // A cancelled session takes no part: it shares its cell with whatever runs there.
  const byCell = new Map<string, ScheduleSlot>();
  for (const slot of result) {
    const key = makeCellId(slot.day_of_week, formatTime(slot.start_time));
    const existing = byCell.get(key);
    if (!existing || (existing.override_id && !slot.override_id)) {
      byCell.set(key, slot);
    }
  }
  return [...Array.from(byCell.values()), ...cancelledOnDate];
}

/**
 * The Bookings page opened on this session's date with its card selected - where a double-click on
 * a This Week card goes. Every card has an address (`sessionPath`): a weekly or one-time slot by
 * its slot id, a class added for one date (an `added` override, no slot row) by its class id.
 */
export function sessionBookingsPath(
  slot: Pick<ScheduleSlot, "id" | "class_id" | "original_schedule_id" | "override_type">,
  dateStr: string,
): string | null {
  if (!dateStr) return null;
  return slot.override_type === "added"
    ? sessionPath({ date: dateStr, classId: slot.class_id })
    : sessionPath({ date: dateStr, scheduleId: slot.original_schedule_id ?? slot.id });
}

/** A card that is cancelled for its date only: a cancelling override, or a one-time class switched off. */
export const isCancelledOnDate = (slot: Pick<ScheduleSlot, "is_cancelled" | "override_id" | "specific_date" | "override_type">) =>
  !!slot.is_cancelled && (!!slot.specific_date || (!!slot.override_id && slot.override_type !== "added"));

/** Duration options for override application */
export const OVERRIDE_DURATION_OPTIONS = [
  { label: "This week only", weeks: 1 },
  { label: "Next 2 weeks", weeks: 2 },
  { label: "Next 4 weeks", weeks: 4 },
];
