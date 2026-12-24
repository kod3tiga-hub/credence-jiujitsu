/**
 * Public reads for special classes - the homepage section and the public schedule.
 * Kept free of admin imports so the homepage chunk stays small.
 */

import { supabase } from "@/integrations/supabase/client";
import { effectiveCapacity } from "@/lib/classCapacity";
import { todayJakartaYmd } from "@/lib/format";
import {
  resolveSpecialSession,
  specialDisplayLabel,
  specialKindOf,
  specialSessionRuns,
  type SpecialClassKind,
  type SpecialClassRow,
} from "@/lib/specialClasses";

/** One special class with everything a card needs, already resolved. */
export interface SpecialClassSession {
  id: string;
  label: string;
  title: string;
  description: string | null;
  highlights: string[];
  priceLabel: string | null;
  priceNote: string | null;
  /** any / adults / kids. */
  ageGroup: string;
  posterUrl: string | null;
  kind: SpecialClassKind;
  scheduleId: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  room: string | null;
  coachName: string;
  isGuestCoach: boolean;
  /** The class this session books as - its name, level and id. */
  classId: string | null;
  className: string;
  classSlug: string | null;
  skillLevel: string | null;
  /** null when capacity is unlimited or the count could not be read. */
  spotsLeft: number | null;
  capacity: number;
}

const SPECIAL_SELECT = `
  *,
  schedule:class_schedule!special_classes_schedule_id_fkey(
    id, day_of_week, specific_date, start_time, end_time, room, is_cancelled, is_active,
    coach_id, extra_coach_ids,
    class:classes!class_schedule_class_id_fkey(id, name, slug, skill_level, max_capacity),
    coach:coaches!class_schedule_coach_id_fkey(full_name)
  )
`;

interface Options {
  /** Also return sessions whose slot no longer runs that date (admin listings). */
  includeHidden?: boolean;
  /** Reads the Class List capacity switch, so "spots left" matches the Book page. */
  capacityLimitsOn?: boolean;
}

/**
 * Every special class between two dates, newest first by date, with the session
 * details resolved (that date's override wins, then a guest coach).
 */
export async function fetchSpecialClassSessions(
  from: string,
  to: string,
  { includeHidden = false, capacityLimitsOn = true }: Options = {},
): Promise<SpecialClassSession[]> {
  const { data, error } = await supabase
    .from("special_classes")
    .select(SPECIAL_SELECT)
    .gte("session_date", from)
    .lte("session_date", to)
    .order("session_date", { ascending: true });
  if (error) throw error;

  const rows = (data as any[]) || [];
  if (rows.length === 0) return [];

  // That date's override, for the takeovers whose session was retimed or recoached.
  const scheduleIds = [...new Set(rows.map((r) => r.schedule_id).filter(Boolean))];
  const { data: overrideRows } = await supabase
    .from("schedule_overrides")
    .select("schedule_id, override_date, start_time, end_time, room, is_cancelled, override_type, coaches!schedule_overrides_coach_id_fkey(full_name)")
    .in("schedule_id", scheduleIds)
    .gte("override_date", from)
    .lte("override_date", to);
  const overrides = new Map<string, any>();
  for (const ov of (overrideRows as any[]) || []) {
    overrides.set(`${ov.schedule_id}|${ov.override_date}`, {
      ...ov,
      coach_name: ov.coaches?.full_name || "",
    });
  }

  // Extra coach names, so a multi-coach session reads the same as everywhere else.
  const extraIds = [...new Set(rows.flatMap((r) => (r.schedule?.extra_coach_ids as string[]) || []))];
  const extraNames = new Map<string, string>();
  if (extraIds.length > 0) {
    const { data: coachRows } = await supabase.from("coaches").select("id, full_name").in("id", extraIds);
    for (const c of (coachRows as any[]) || []) extraNames.set(c.id, c.full_name);
  }

  const counts = await fetchBookedCounts();

  const sessions: SpecialClassSession[] = [];
  for (const raw of rows) {
    const schedule = raw.schedule;
    if (!schedule) continue;

    const coachNames = [
      schedule.coach?.full_name,
      ...((schedule.extra_coach_ids as string[]) || []).map((id) => extraNames.get(id)),
    ].filter(Boolean) as string[];

    const slot = {
      id: schedule.id,
      day_of_week: schedule.day_of_week,
      start_time: schedule.start_time,
      end_time: schedule.end_time,
      specific_date: schedule.specific_date,
      is_cancelled: schedule.is_cancelled,
      is_active: schedule.is_active,
      room: schedule.room,
      coach_names: coachNames,
      class_name: schedule.class?.name || "",
    };

    const override = overrides.get(`${schedule.id}|${raw.session_date}`) || null;
    if (!includeHidden && !specialSessionRuns(slot, raw.session_date, override)) continue;

    const row = raw as SpecialClassRow;
    const resolved = resolveSpecialSession(row, slot, override);
    const capacity = effectiveCapacity(schedule.class?.max_capacity, capacityLimitsOn);
    const booked = counts.get(`${schedule.id}|${raw.session_date}`);

    sessions.push({
      id: row.id,
      label: specialDisplayLabel(row),
      title: row.title,
      description: row.description,
      highlights: row.highlights || [],
      priceLabel: row.price_label,
      priceNote: row.price_note,
      ageGroup: row.age_group ?? "any",
      posterUrl: row.poster_url,
      kind: specialKindOf(slot),
      scheduleId: schedule.id,
      sessionDate: row.session_date,
      startTime: resolved.startTime,
      endTime: resolved.endTime,
      room: resolved.room,
      coachName: resolved.coachName,
      isGuestCoach: resolved.isGuestCoach,
      classId: schedule.class?.id || null,
      // No class = an open special class: anyone signed in can book it.
      className: schedule.class?.name || (schedule.class_id ? "" : "Open to everyone"),
      classSlug: schedule.class?.slug || null,
      skillLevel: schedule.class?.skill_level || (schedule.class_id ? null : "all-levels"),
      capacity,
      spotsLeft: capacity === 0 || booked === undefined ? null : Math.max(0, capacity - booked),
    });
  }

  return sessions;
}

/**
 * Booked seats per `${schedule_id}|${date}`. The RPC is the only way the public can
 * read them - `bookings` RLS shows a visitor nothing (see SchedulePage).
 */
async function fetchBookedCounts(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const { data, error } = await supabase.rpc("get_schedule_booking_counts", { p_from: todayJakartaYmd() });
  if (error) return counts;
  for (const row of (data as any[]) || []) {
    const key = row.schedule_id || row.class_id;
    if (!key || !row.booking_date) continue;
    counts.set(`${key}|${row.booking_date}`, Number(row.booked_count) || 0);
  }
  return counts;
}
