import type { ScheduleSlot, ScheduleOverride } from "./scheduleTypes";
import { OPEN_SESSION_CLASS } from "@/lib/specialClasses";

/**
 * Map a raw `class_schedule` row (with joined classes/coaches) into a ScheduleSlot.
 * `coachMap` resolves extra_coach_ids that aren't part of the join.
 */
export function mapScheduleRow(s: any, coachMap: Map<string, string>): ScheduleSlot {
  const extraIds: string[] = s.extra_coach_ids || [];
  const allCoachIds = [s.coach_id, ...extraIds].filter(Boolean) as string[];
  const primaryName: string =
    s.coaches?.full_name || (s.coach_id ? coachMap.get(s.coach_id) : null) || "TBD";
  const allNames = [primaryName, ...extraIds.map((id: string) => coachMap.get(id) || "Unknown")];
  // No class = an open special class (free for all).
  const cls = s.classes || (s.class_id ? null : OPEN_SESSION_CLASS);
  return {
    ...s,
    class_name: cls?.name || "Unknown",
    class_type: cls?.class_type || "Unknown",
    card_dot_color: s.classes?.card_dot_color ?? null,
    card_border_color: s.classes?.card_border_color ?? null,
    coach_ids: allCoachIds,
    coach_name: allNames.join(", "),
    coach_names: allNames,
  } as ScheduleSlot;
}

/** Map a raw `schedule_overrides` row (with joined classes/coaches) into a ScheduleOverride. */
export function mapOverrideRow(o: any, coachMap: Map<string, string>): ScheduleOverride {
  const extraIds: string[] = o.extra_coach_ids || [];
  const allCoachIds = [o.coach_id, ...extraIds].filter(Boolean) as string[];
  const primaryName: string =
    o.coaches?.full_name || (o.coach_id ? coachMap.get(o.coach_id) : null) || "TBD";
  const allNames = [primaryName, ...extraIds.map((id: string) => coachMap.get(id) || "Unknown")];
  return {
    ...o,
    class_name: o.classes?.name || "Unknown",
    class_type: o.classes?.class_type || "Unknown",
    card_dot_color: o.classes?.card_dot_color ?? null,
    card_border_color: o.classes?.card_border_color ?? null,
    coach_ids: allCoachIds,
    coach_name: allNames.join(", "),
    coach_names: allNames,
  } as ScheduleOverride;
}
