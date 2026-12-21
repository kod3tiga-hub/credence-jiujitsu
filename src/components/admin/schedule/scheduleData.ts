import { supabase } from "@/integrations/supabase/client";

// Raw Supabase reads for the Schedule Manager
// These return Supabase query builders / promises; mapping into domain objects
// lives in scheduleMappers.ts and the data hook.

const SCHEDULE_SLOT_SELECT =
  "*, classes!class_schedule_class_id_fkey(name, class_type, card_dot_color, card_border_color), coaches!class_schedule_coach_id_fkey(full_name)";

/**
 * The weekly template. One-time slots (a special class's own session) are excluded:
 * they belong to one date, so the template must never show or move them.
 */
export const fetchScheduleRows = () =>
  supabase
    .from("class_schedule")
    .select(SCHEDULE_SLOT_SELECT)
    .is("specific_date", null)
    .not("day_of_week", "is", null)
    .order("start_time");

/**
 * One-time slots inside the viewed week: a class added for one date only, and the
 * sessions special classes own (a one-time slot is a special class only when a
 * `special_classes` row points at it).
 */
export const fetchOneTimeSlotRows = (dateFrom: string, dateTo: string) =>
  supabase
    .from("class_schedule")
    .select(SCHEDULE_SLOT_SELECT)
    .not("specific_date", "is", null)
    .gte("specific_date", dateFrom)
    .lte("specific_date", dateTo)
    .order("start_time");

export const fetchOverrideRows = (dateFrom: string, dateTo: string) =>
  supabase
    .from("schedule_overrides")
    .select(
      "*, classes!schedule_overrides_class_id_fkey(name, class_type, card_dot_color, card_border_color), coaches!schedule_overrides_coach_id_fkey(full_name)",
    )
    .gte("override_date", dateFrom)
    .lte("override_date", dateTo);

/** Special classes inside the viewed week (both kinds - see src/lib/specialClasses.ts). */
export const fetchSpecialClassRows = (dateFrom: string, dateTo: string) =>
  supabase
    .from("special_classes")
    .select("*")
    .gte("session_date", dateFrom)
    .lte("session_date", dateTo);

export const fetchClassRows = () =>
  supabase
    .from("classes")
    .select("id, name, class_type, category, card_dot_color, card_border_color")
    .eq("is_active", true)
    .order("order", { ascending: true });

export const fetchCoachRows = () =>
  supabase.from("coaches").select("id, full_name").eq("is_active", true);

/** Count of upcoming, non-cancelled bookings for a schedule slot (warning before destructive edits). */
export const fetchUpcomingBookingCount = async (
  scheduleId: string,
  todayIso: string,
): Promise<number> => {
  const { count, error } = await supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("schedule_id", scheduleId)
    .gte("booking_date", todayIso)
    .neq("status", "cancelled");
  return error ? 0 : count ?? 0;
};

/**
 * How many bookings deleting these slots would cancel: `confirmed`, session not
 * started yet (Asia/Jakarta). The count and the BEFORE DELETE trigger read the
 * same SQL function, so this is exactly the number the database cancels.
 * `null` when the count could not be read - callers treat that as "maybe some".
 */
export const fetchCancellableBookingCount = async (
  scheduleIds: string[],
): Promise<number | null> => {
  if (scheduleIds.length === 0) return 0;
  const { data, error } = await supabase.rpc("count_cancellable_schedule_bookings", {
    p_schedule_ids: scheduleIds,
  });
  return error || typeof data !== "number" ? null : data;
};

/**
 * How many bookings deleting a class would cancel: those on all its slots (DELETE CLASS's
 * cascade). `null` when the count could not be read.
 */
export const fetchClassCancellableBookingCount = async (classId: string): Promise<number | null> => {
  const { data, error } = await supabase.from("class_schedule").select("id").eq("class_id", classId);
  if (error) return null;
  return fetchCancellableBookingCount((data ?? []).map((row) => row.id));
};

/**
 * How many bookings cancelling one session on these dates would cancel - the rule
 * trg_cancel_bookings_on_override_cancel / _on_one_time_cancel apply. `null` when
 * the count could not be read; callers say "any bookings" instead of a number.
 */
export const fetchCancellableSessionBookingCount = async (
  scheduleId: string,
  dates: string[],
): Promise<number | null> => {
  if (dates.length === 0) return 0;
  const { data, error } = await supabase.rpc("count_cancellable_session_bookings", {
    p_schedule_id: scheduleId,
    p_dates: dates,
  });
  return error || typeof data !== "number" ? null : data;
};
