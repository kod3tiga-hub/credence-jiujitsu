import { format, isToday as isDateToday } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { resolveScheduleClassType, getScheduleClassColor, type TrainingFormat } from "@/lib/scheduleClassColors";
import { SPECIAL_LEGEND_KEY, withOpenSessionClass } from "@/lib/specialClasses";
import {
  fetchSpecialClassSessions, type SpecialClassSession,
} from "@/services/specialClasses/specialClassQueries";

/**
 * The public timetable's data - shared by the `/schedule` page and the homepage's
 * mini schedule so both read the same sessions, overrides and special classes.
 */

export interface ScheduleSlot {
  id: string;                // class_schedule.id
  class_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  coach_id: string | null;
  /** Additional coach IDs beyond the primary */
  extra_coach_ids: string[];
  room: string | null;
  /** Slot-level Gi/No-Gi format. */
  training_format?: TrainingFormat;
  /** Set on a one-time session (a special class): the only date it runs. */
  specific_date?: string | null;
  class: {
    id: string;
    name: string;
    class_type: string;
    category: string | null;
    max_capacity: number | null;
    description: string | null;
    skill_level: string | null;
    card_dot_color: string | null;
    card_border_color: string | null;
    /** The class photo uploaded in the Class Manager (the one the website shows). */
    image_url?: string | null;
    /** Who can join (Class Manager → Who can join): age range and gender rule. */
    min_age?: number | null;
    max_age?: number | null;
    gender_rule?: string | null;
  };
  coach: {
    full_name: string;
    photo_url: string | null;
    belt_rank: string | null;
  } | null;
}

// Live schedule data
// Every public-schedule query refetches every 30 s and when the tab becomes
// visible again; the `/schedule` page's realtime channel also invalidates them.
export const LIVE_QUERY = { staleTime: 0, refetchInterval: 30_000, refetchOnWindowFocus: true } as const;
export const LIVE_KEY = ["public-schedule"] as const;

export interface ScheduleSlotsData {
  slots: ScheduleSlot[];
  /** `${schedule_id|class_id}|${booking_date}` → non-cancelled bookings. */
  counts: Record<string, number>;
  /** False when the counts RPC failed - capacity is then shown as unknown. */
  countsLoaded: boolean;
}

export async function fetchScheduleSlots(): Promise<ScheduleSlotsData> {
  const { data, error } = await supabase
    .from("class_schedule")
    .select(`
      *,
      class:classes!class_schedule_class_id_fkey(id, name, class_type, category, max_capacity, description, skill_level, card_dot_color, card_border_color, image_url, min_age, max_age, gender_rule),
      coach:coaches!class_schedule_coach_id_fkey(full_name, photo_url, belt_rank)
    `)
    .eq("is_active", true)
    .eq("is_cancelled", false)
    .order("day_of_week")
    .order("start_time");

  if (error) throw error;

  // Filter out slots with missing class payloads to avoid render-time crashes. An open
  // special class (no class) gets the stand-in class first, so it is kept.
  const slots = (data || []).map((s: any) => withOpenSessionClass(s)).filter((s: any) =>
    s.class && typeof s.class.name === "string" && typeof s.class.class_type === "string"
  ) as ScheduleSlot[];
  if (slots.length === 0) return { slots, counts: {}, countsLoaded: true };

  // Booking counts come from an RPC because RLS on `bookings` only lets a
  // user see their own rows (or admins see all). A direct count would
  // always return 0 for the public/anon schedule view, leaving every class
  // stuck at full capacity. The RPC returns only aggregated counts per
  // (schedule_id, booking_date) - no per-user detail leaks.
  // Keyed by `${schedule_id|class_id}|${booking_date}` so each date is
  // tracked independently. Includes "attended" so check-ins don't free up
  // a seat.
  const today = format(new Date(), "yyyy-MM-dd");
  const { data: countData, error: countError } = await supabase.rpc(
    "get_schedule_booking_counts",
    { p_from: today },
  );
  if (countError) {
    console.error("Failed to fetch live booking counts:", countError);
    return { slots, counts: {}, countsLoaded: false };
  }
  const counts: Record<string, number> = {};
  (countData as any[] | null || []).forEach((row) => {
    const slotKey = row.schedule_id || row.class_id;
    if (!slotKey || !row.booking_date) return;
    counts[`${slotKey}|${row.booking_date}`] = Number(row.booked_count) || 0;
  });
  return { slots, counts, countsLoaded: true };
}

export async function fetchScheduleOverrides(dateFrom: string, dateTo: string): Promise<any[]> {
  const { data, error } = await supabase
    .from("schedule_overrides")
    .select("*, classes!schedule_overrides_class_id_fkey(id, name, class_type, category, max_capacity, description, skill_level, card_dot_color, card_border_color, image_url, min_age, max_age, gender_rule), coaches!schedule_overrides_coach_id_fkey(full_name, photo_url, belt_rank)")
    .gte("override_date", dateFrom)
    .lte("override_date", dateTo);
  if (error) throw error;
  return data || [];
}

/**
 * `${schedule_id}|${date}` → the special class replacing how that session reads.
 * Keyed by session, not by time: a takeover follows its session even when that date's
 * override moved it (src/lib/specialClasses.ts).
 */
export async function fetchSpecialLookup(from: string, to: string): Promise<Map<string, SpecialClassSession>> {
  const sessions = await fetchSpecialClassSessions(from, to);
  const map = new Map<string, SpecialClassSession>();
  for (const session of sessions) map.set(`${session.scheduleId}|${session.sessionDate}`, session);
  return map;
}

/** Check if a time slot (HH:MM) has already passed today */
export function isSlotPassed(timeStr: string, date: Date): boolean {
  if (!isDateToday(date)) return false;
  const now = new Date();
  const [h, m] = timeStr.split(":").map(Number);
  return now.getHours() > h || (now.getHours() === h && now.getMinutes() > m);
}

/**
 * The sessions that run on one date: the weekly slots for that weekday plus any
 * one-time session on that date, with the date's overrides folded in (cancelled →
 * removed, modified → merged, added → new slot).
 */
export function slotsForDate(slots: ScheduleSlot[], overrides: any[], dow: number, dateStr?: string): ScheduleSlot[] {
  // A one-time session (a special class) runs on its own date only. Without a date to
  // compare it is left out, so it never leaks into a weekday it does not belong to.
  let daySlots = slots
    .filter((s) => s.day_of_week === dow && (!s.specific_date || s.specific_date === dateStr))
    .sort((a, b) => a.start_time.localeCompare(b.start_time));

  if (!dateStr || overrides.length === 0) return daySlots;

  // Apply overrides for this specific date
  const dayOverrides = overrides.filter((o: any) => o.override_date === dateStr);
  if (dayOverrides.length === 0) return daySlots;

  // Process modifications and cancellations
  const cancelledIds = new Set<string>();
  const modifiedMap = new Map<string, any>();
  const addedSlots: ScheduleSlot[] = [];

  for (const ov of dayOverrides) {
    if (ov.override_type === "cancelled" || ov.is_cancelled) {
      if (ov.schedule_id) cancelledIds.add(ov.schedule_id);
    } else if (ov.override_type === "modified" && ov.schedule_id) {
      modifiedMap.set(ov.schedule_id, ov);
    } else if (ov.override_type === "added") {
      addedSlots.push({
        id: `override-${ov.id}`,
        class_id: ov.class_id,
        day_of_week: dow,
        start_time: ov.start_time,
        end_time: ov.end_time,
        coach_id: ov.coach_id,
        extra_coach_ids: ov.extra_coach_ids || [],
        room: ov.room,
        training_format: ov.training_format ?? null,
        class: ov.classes || { id: ov.class_id, name: "Added Class", class_type: "unknown", category: null, max_capacity: null, description: null, skill_level: null, card_dot_color: null, card_border_color: null },
        coach: ov.coaches || null,
      } as any);
    }
  }

  // Filter out cancelled, apply modifications
  const recurringDaySlots = daySlots;
  daySlots = recurringDaySlots
    .filter((s) => !cancelledIds.has(s.id))
    .map((s) => {
      const mod = modifiedMap.get(s.id);
      if (!mod) return s;
      const targetOccupied = recurringDaySlots.some((other) => {
        if (other.id === s.id || cancelledIds.has(other.id)) return false;
        const otherMod = modifiedMap.get(other.id);
        const otherStart = otherMod?.start_time || other.start_time;
        return otherStart.slice(0, 5) === mod.start_time.slice(0, 5);
      });
      if (targetOccupied) return s;
      return {
        ...s,
        coach_id: mod.coach_id ?? s.coach_id,
        extra_coach_ids: mod.extra_coach_ids ?? s.extra_coach_ids ?? [],
        start_time: mod.start_time ?? s.start_time,
        end_time: mod.end_time ?? s.end_time,
        room: mod.room ?? s.room,
        training_format: mod.training_format ?? s.training_format,
        coach: mod.coaches || s.coach,
      };
    });

  // Add new slots, then defensively collapse legacy collisions. An unchanged
  // recurring slot wins over a moved/added override at the same start time.
  const byStart = new Map<string, ScheduleSlot>();
  for (const slot of [...daySlots, ...addedSlots]) {
    const key = slot.start_time.slice(0, 5);
    const existing = byStart.get(key);
    const existingIsOverride =
      existing && (existing.id.startsWith("override-") || modifiedMap.has(existing.id));
    const slotIsOverride = slot.id.startsWith("override-") || modifiedMap.has(slot.id);
    if (!existing || (existingIsOverride && !slotIsOverride)) {
      byStart.set(key, slot);
    }
  }
  return Array.from(byStart.values()).sort((a, b) => a.start_time.localeCompare(b.start_time));
}

/** A slot's coaches, primary first, resolved through the public coaches lookup. */
export function slotCoaches(slot: ScheduleSlot, coachMap: Map<string, string>) {
  const primaryCoachName = slot.coach?.full_name || (slot.coach_id ? coachMap.get(slot.coach_id) : undefined);
  const extraIds: string[] = slot.extra_coach_ids || [];
  return [
    ...(primaryCoachName && slot.coach_id ? [{ name: primaryCoachName, coachId: slot.coach_id }] : []),
    ...extraIds.map((id) => ({ name: coachMap.get(id) || "Coach", coachId: id })),
  ];
}

export interface LegendEntry {
  key: string;
  dotColor: string | null;
  label: string;
  resolvedKey: string;
}

/**
 * The interactive legend: one entry per class in the schedule (keyed by class_id,
 * labelled with the real class name), plus Special Class when one is on.
 */
export function buildLegendEntries(slots: ScheduleSlot[], hasSpecials: boolean): LegendEntry[] {
  const seen = new Map<string, LegendEntry>();
  for (const s of slots) {
    // An open special class has no class; the Special Class entry below covers it.
    if (!s.class_id) continue;
    if (!seen.has(s.class_id)) {
      const resolvedKey = resolveScheduleClassType({
        class_type: s.class.class_type,
        category: s.class.category,
        training_format: s.training_format,
      });
      seen.set(s.class_id, {
        key: s.class_id,
        dotColor: s.class.card_dot_color ?? null,
        label: s.class.name,
        resolvedKey,
      });
    } else if (!seen.get(s.class_id)!.dotColor && s.class.card_dot_color) {
      seen.set(s.class_id, { ...seen.get(s.class_id)!, dotColor: s.class.card_dot_color });
    }
  }
  if (hasSpecials) {
    seen.set(SPECIAL_LEGEND_KEY, {
      key: SPECIAL_LEGEND_KEY,
      dotColor: null,
      label: getScheduleClassColor("special").label,
      resolvedKey: "special",
    });
  }
  return Array.from(seen.values());
}
