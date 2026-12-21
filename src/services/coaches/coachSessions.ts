import { supabase } from "@/integrations/supabase/client";
import { todayJakartaYmd } from "@/lib/format";
import { fetchAllPages, fetchByIdChunks } from "@/lib/supabasePaging";
import { fetchOneTimeSlotRows, fetchOverrideRows, fetchScheduleRows } from "@/components/admin/schedule/scheduleData";
import { mapOverrideRow, mapScheduleRow } from "@/components/admin/schedule/scheduleMappers";
import { addDaysYmd } from "@/lib/portalFormat";
import {
  coachPastSessions, coachUpcomingSessions,
  type CoachSession, type CoachUpcomingSession,
  type PastSessionBooking, type PastSessionChange, type PastSessionCheckIn, type PastSessionSlot,
} from "@/lib/sessionCoach";

/**
 * A coach's classes for Coach Detail and the Bookings coach drawer, by session coach
 * (src/lib/sessionCoach.ts). Every read throws, so a failure is
 * a load failure, never "No activity recorded yet".
 */

const NO_NAMES = new Map<string, string>();

const ids = (rows: { schedule_id: string | null }[]) => rows.map((r) => r.schedule_id).filter((id): id is string => !!id);

/** The past sessions (before today, Jakarta) this coach was the session coach of, newest first. */
export async function getCoachSessionHistory(coachId: string): Promise<CoachSession[]> {
  const today = todayJakartaYmd();
  // Where the coach may have taught: their weekly slots now, dates changed to them, and
  // sessions they checked in to.
  const [primary, extra, changedToPrimary, changedToExtra, ownCheckIns] = await Promise.all([
    fetchAllPages<{ id: string }>((from, to) =>
      supabase.from("class_schedule").select("id").eq("coach_id", coachId).order("id").range(from, to)),
    fetchAllPages<{ id: string }>((from, to) =>
      supabase.from("class_schedule").select("id").contains("extra_coach_ids", [coachId]).order("id").range(from, to)),
    fetchAllPages<{ schedule_id: string | null }>((from, to) =>
      supabase.from("schedule_overrides").select("schedule_id").eq("coach_id", coachId).lt("override_date", today).order("id").range(from, to)),
    fetchAllPages<{ schedule_id: string | null }>((from, to) =>
      supabase.from("schedule_overrides").select("schedule_id").contains("extra_coach_ids", [coachId]).lt("override_date", today).order("id").range(from, to)),
    fetchAllPages<{ schedule_id: string | null }>((from, to) =>
      supabase.from("coach_session_attendance").select("schedule_id").eq("coach_id", coachId).lt("session_date", today).order("id").range(from, to)),
  ]);
  const scheduleIds = [...new Set([
    ...primary.map((s) => s.id),
    ...extra.map((s) => s.id),
    ...ids(changedToPrimary),
    ...ids(changedToExtra),
    ...ids(ownCheckIns),
  ])];
  if (scheduleIds.length === 0) return [];

  const [slotRows, changes, checkIns, bookings, freezeFrom, coaches] = await Promise.all([
    fetchByIdChunks<any>(scheduleIds, (chunk) =>
      supabase
        .from("class_schedule")
        .select("id, coach_id, extra_coach_ids, start_time, end_time, class:classes!class_schedule_class_id_fkey(name, class_type, card_border_color)")
        .in("id", chunk)
        .order("id")),
    fetchByIdChunks<PastSessionChange>(scheduleIds, (chunk) =>
      supabase
        .from("schedule_overrides")
        .select("schedule_id, override_date, coach_id, extra_coach_ids, override_type, is_cancelled, start_time, end_time")
        .in("schedule_id", chunk)
        .lt("override_date", today)
        .order("id") as any),
    fetchByIdChunks<PastSessionCheckIn>(scheduleIds, (chunk) =>
      supabase
        .from("coach_session_attendance")
        .select("schedule_id, session_date, coach_id, class_name_snapshot")
        .in("schedule_id", chunk)
        .lt("session_date", today)
        .order("id") as any),
    fetchByIdChunks<PastSessionBooking>(scheduleIds, (chunk) =>
      supabase
        .from("bookings")
        .select("schedule_id, booking_date, user_id, status, class_name_snapshot, class_time_snapshot, coach_name_snapshot")
        .in("schedule_id", chunk)
        .lt("booking_date", today)
        .neq("status", "cancelled")
        .order("id") as any),
    // Dates before it have no change rows; their booking snapshots decide (src/lib/sessionCoach.ts).
    supabase.rpc("past_data_freeze_from").then(({ data, error }) => {
      if (error) throw error;
      return (data as string | null) ?? null;
    }),
    fetchAllPages<{ id: string; full_name: string | null }>((from, to) =>
      supabase.from("coaches").select("id, full_name").order("id").range(from, to)),
  ]);
  const slots: PastSessionSlot[] = slotRows.map((s) => ({
    id: s.id,
    coach_id: s.coach_id,
    extra_coach_ids: s.extra_coach_ids,
    start_time: s.start_time,
    end_time: s.end_time,
    class_name: s.class?.name ?? null,
    class_type: s.class?.class_type ?? null,
    card_border_color: s.class?.card_border_color ?? null,
  }));
  return coachPastSessions(coachId, { slots, changes, checkIns, bookings, freezeFrom, coaches });
}

/**
 * The sessions this coach teaches from today (Jakarta) for `days` days, with that date's
 * changes and the one-time sessions - read with the Schedule page's own queries.
 */
export async function getCoachUpcomingSessions(coachId: string, days = 14): Promise<CoachUpcomingSession[]> {
  const fromYmd = todayJakartaYmd();
  const toYmd = addDaysYmd(fromYmd, days - 1);
  const [weekly, overrides, oneTime] = await Promise.all([
    fetchScheduleRows(),
    fetchOverrideRows(fromYmd, toYmd),
    fetchOneTimeSlotRows(fromYmd, toYmd),
  ]);
  if (weekly.error) throw weekly.error;
  if (overrides.error) throw overrides.error;
  if (oneTime.error) throw oneTime.error;
  return coachUpcomingSessions(coachId, {
    // A weekly slot switched off runs on no date.
    recurringSlots: (weekly.data || []).filter((s: any) => !s.is_cancelled).map((s: any) => mapScheduleRow(s, NO_NAMES)),
    overrides: (overrides.data || []).map((o: any) => mapOverrideRow(o, NO_NAMES)),
    oneTimeSlots: (oneTime.data || []).map((s: any) => mapScheduleRow(s, NO_NAMES)),
    fromYmd,
    days,
  });
}
