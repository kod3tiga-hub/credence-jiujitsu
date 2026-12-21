import { addDays, format } from "date-fns";
import { DAYS_CONFIG, formatTime, makeCellId, parseCellId } from "./schedule-utils";
import type { SpecialCellItem } from "@/lib/specialClasses";
import type { ScheduleSlot, WeekDate } from "./scheduleTypes";

/** Day columns for the week containing `weekStart` (Mon-first ordering from DAYS_CONFIG). */
export function computeWeekDates(weekStart: Date): WeekDate[] {
  return DAYS_CONFIG.map((d) => {
    // Map dow to offset from Monday (weekStartsOn: 1)
    const offset = d.dow === 0 ? 6 : d.dow - 1;
    const date = addDays(weekStart, offset);
    return { dow: d.dow, dateStr: format(date, "yyyy-MM-dd"), date };
  });
}

/** Sorted union of slot times, custom rows, and special-class cell times. */
export function computeTimeSlots(
  slots: ScheduleSlot[],
  customTimeSlots: string[],
  specialByCell: Map<string, SpecialCellItem[]>,
): string[] {
  const times = new Set<string>();
  slots.forEach((s) => times.add(formatTime(s.start_time)));
  customTimeSlots.forEach((t) => times.add(t));
  specialByCell.forEach((_, cellId) => {
    const parsed = parseCellId(cellId);
    if (parsed) times.add(parsed.time);
  });
  return Array.from(times).sort();
}

/** Index slots by `cell-${dow}-${time}` for grid lookup. */
export function buildSlotsMap(slots: ScheduleSlot[]): Map<string, ScheduleSlot[]> {
  const map = new Map<string, ScheduleSlot[]>();
  slots.forEach((slot) => {
    const key = makeCellId(slot.day_of_week, formatTime(slot.start_time));
    const arr = map.get(key) || [];
    arr.push(slot);
    map.set(key, arr);
  });
  return map;
}
