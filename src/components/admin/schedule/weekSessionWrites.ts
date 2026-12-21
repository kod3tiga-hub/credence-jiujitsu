import { parseSpecialAgeGroup } from "@/lib/classEligibility";
import { supabase } from "@/integrations/supabase/client";
import type { SpecialClassRow } from "@/lib/specialClasses";
import { formatTime } from "./schedule-utils";
import type { ScheduleOverride, ScheduleSlot } from "./scheduleTypes";

/**
 * The This Week writes a drag and a chip drop share: the session
 * values the save paths take, and putting a weekly slot's date back as it was (Undo).
 */

/** The session fields `save_session_override` / the one-time save take, at a given time. */
export const sessionAt = (slot: ScheduleSlot, start: string, end: string, coachIds = slot.coach_ids || []) => ({
  class_id: slot.class_id,
  coach_ids: coachIds,
  start_time: start,
  end_time: end,
  room: slot.room || null,
  is_cancelled: false,
  training_format: slot.training_format ?? null,
});

export const overrideSession = (override: ScheduleOverride) => ({
  class_id: override.class_id,
  coach_ids: override.coach_ids || [override.coach_id, ...(override.extra_coach_ids || [])].filter(Boolean),
  start_time: formatTime(override.start_time),
  end_time: formatTime(override.end_time),
  room: override.room || null,
  is_cancelled: !!override.is_cancelled,
  training_format: override.training_format ?? null,
});

export const specialDetails = (row: SpecialClassRow) => ({
  label: row.label,
  title: row.title,
  coach_display: row.coach_display,
  description: row.description,
  highlights: row.highlights || [],
  price_label: row.price_label,
  price_note: row.price_note,
  poster_url: row.poster_url,
  age_group: parseSpecialAgeGroup(row.age_group),
});

/**
 * Puts a weekly slot's date back as it was: its old change, or the plain weekly class.
 * `booked`: members were told the new time or coach. Removing the change tells nobody (only an
 * insert or update of `schedule_overrides` notifies), so the weekly values are written as
 * a change instead and they are told again.
 */
export async function restoreWeeklyDate(
  recurringSlots: ScheduleSlot[],
  scheduleId: string,
  date: string,
  before: ScheduleOverride | null,
  booked = false,
) {
  if (before) {
    const { error } = await supabase.rpc("save_session_override", {
      p_dates: [date], p_session: overrideSession(before), p_schedule_id: scheduleId,
    });
    return error;
  }
  if (!booked) {
    const removed = await supabase
      .from("schedule_overrides").delete()
      .eq("schedule_id", scheduleId).eq("override_date", date)
      .select("id");
    if (removed.error) return removed.error;
    if ((removed.data ?? []).length > 0) return null;
  }
  // Booked, or a sub-admin (DELETE is admin-only and RLS skips it silently): the date gets
  // the weekly class's own values as an ordinary change.
  const weekly = recurringSlots.find((slot) => slot.id === scheduleId);
  if (!weekly) return null;
  const { error } = await supabase.rpc("save_session_override", {
    p_dates: [date],
    p_session: sessionAt(weekly, formatTime(weekly.start_time), formatTime(weekly.end_time)),
    p_schedule_id: scheduleId,
  });
  return error;
}
