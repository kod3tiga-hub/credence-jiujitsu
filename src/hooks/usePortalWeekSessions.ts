import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useClassCapacityLimits } from "@/hooks/useClassCapacityLimits";
import { useCoachMap } from "@/hooks/useMemberPortal";
import { useLiveScheduleRefresh } from "@/hooks/useLiveSchedule";
import { effectiveCapacity } from "@/lib/classCapacity";
import { todayJakartaYmd } from "@/lib/format";
import { addDaysYmd, hm, nowJakartaMinutes, toMinutes, weekdayOf } from "@/lib/portalFormat";
import {
  LIVE_KEY, LIVE_QUERY, fetchScheduleOverrides, fetchScheduleSlots, fetchSpecialLookup, slotCoaches, slotsForDate,
  type ScheduleSlot,
} from "@/services/schedule/publicSchedule";
import { classPhotoFor, type ClassPhoto } from "@/components/portal/portalTheme";
import type { ProgramAudience } from "@/lib/agePolicy";
import { planListsClass } from "@/lib/classAccess";
import { classJoinLabel, classJoinRuleOf, combinedJoinRule, sessionFitCheck, specialAgeRule, type ClassJoinPerson, type ClassJoinRule } from "@/lib/classEligibility";

/**
 * The real timetable for the member portal, read through the same `["public-schedule", …]`
 * queries as `/schedule` and the homepage, with the same realtime refresh (`useLiveScheduleRefresh`).
 * A date's overrides are folded in by `slotsForDate()`; a session cancelled for that date is
 * kept here (flagged) so Book can show it as Cancelled, and a moved one says where it moved from.
 */

export interface TimetableSession {
  /** `${scheduleId}|${date}` */
  key: string;
  scheduleId: string;
  date: string;
  start: string;
  end: string;
  /** What the session is called (a special class's title wins). */
  name: string;
  /** The class behind it (null = an open special class). */
  classId: string | null;
  className: string;
  classType: string;
  category: string | null;
  trainingFormat: string | null;
  level: string | null;
  description: string | null;
  coach: string;
  /** Who teaches it that date: the lead coach first, then the extra coaches (after the override). */
  coachIds: string[];
  isKids: boolean;
  /** Who can join (the class's age range and gender rule); null for an open special class. */
  joinRule?: ClassJoinRule | null;
  /** The special class's age group as a rule (checked after the class's); null = no limit of its own. */
  specialRule?: ClassJoinRule | null;
  /** "Ages 6–15 · Girls only"; null when the class has no limit. */
  joinLabel?: string | null;
  /** No class behind it: anyone signed in books it, no membership, no limit. */
  isOpen: boolean;
  /** 0 = unlimited. */
  capacity: number;
  booked: number;
  special: { label: string; title: string; coach: string; isGuest: boolean; posterUrl: string | null; description: string | null } | null;
  /** The class kind (Gi / No-Gi / Kids / Open Mat) - filters and labels. */
  photo: ClassPhoto;
  /** The real photo: the special class's poster, else the class photo from the Class Manager. */
  image: string | null;
  /** Where on the academy floor ("Mat 1"), when the admin set it. */
  room: string | null;
  cancelled: boolean;
  /** "Moved from 18:00" when that date's override moved it. */
  changed: string;
}

function toSession(slot: ScheduleSlot, date: string, specials: Map<string, any>, counts: Record<string, number>, capacityOn: boolean, coachMap: Map<string, string>, extra: { cancelled?: boolean; movedFrom?: string } = {}): TimetableSession {
  const sp = specials.get(`${slot.id}|${date}`);
  const isKids = (slot.class?.category || "").toLowerCase() === "kids";
  const name = sp?.title || slot.class.name;
  const joinRule = slot.class_id ? classJoinRuleOf(slot.class) : null;
  const specialRule = sp ? specialAgeRule(sp.title, sp.ageGroup) : null;
  return {
    key: `${slot.id}|${date}`,
    scheduleId: slot.id,
    date,
    start: hm(slot.start_time),
    end: hm(slot.end_time),
    name,
    classId: slot.class_id || null,
    className: slot.class?.name || name,
    classType: slot.class?.class_type || "",
    category: slot.class?.category ?? null,
    trainingFormat: (slot.training_format as string | null) ?? null,
    level: sp?.skillLevel ?? slot.class?.skill_level ?? null,
    description: sp?.description || slot.class?.description || null,
    coach: sp?.coachName || slotCoaches(slot, coachMap).map((c) => c.name).join(" · "),
    coachIds: [slot.coach_id, ...(slot.extra_coach_ids || [])].filter((id): id is string => !!id),
    isKids,
    joinRule,
    specialRule,
    joinLabel: classJoinLabel(combinedJoinRule(joinRule, specialRule)),
    isOpen: !slot.class_id,
    capacity: slot.class_id ? effectiveCapacity(slot.class?.max_capacity, capacityOn) : 0,
    booked: counts[`${slot.id}|${date}`] ?? 0,
    special: sp ? { label: sp.label, title: sp.title, coach: sp.coachName, isGuest: sp.isGuestCoach, posterUrl: sp.posterUrl, description: sp.description } : null,
    photo: classPhotoFor({ category: slot.class?.category, trainingFormat: slot.training_format, name }),
    image: sp?.posterUrl || slot.class?.image_url || null,
    room: ((slot as { room?: string | null }).room || "").trim() || null,
    cancelled: !!extra.cancelled,
    changed: extra.movedFrom ? `Moved from ${extra.movedFrom}` : "",
  };
}

/** Every session from `from` for `days` days, by date. */
export function useTimetable(from: string, days: number) {
  const to = addDaysYmd(from, days - 1);
  const capacityOn = useClassCapacityLimits();
  const coachMap = useCoachMap();
  useLiveScheduleRefresh();

  const slotsQ = useQuery({ queryKey: [...LIVE_KEY, "slots"], queryFn: fetchScheduleSlots, ...LIVE_QUERY });
  const overridesQ = useQuery({ queryKey: [...LIVE_KEY, "overrides", from, to], queryFn: () => fetchScheduleOverrides(from, to), ...LIVE_QUERY });
  const specialsQ = useQuery({ queryKey: [...LIVE_KEY, "special-classes", from, to], queryFn: () => fetchSpecialLookup(from, to), ...LIVE_QUERY });

  const byDate = useMemo(() => {
    const out = new Map<string, TimetableSession[]>();
    const data = slotsQ.data;
    if (!data) return out;
    const overrides = overridesQ.data ?? [];
    const specials = specialsQ.data ?? new Map();
    for (let i = 0; i < days; i += 1) {
      const date = addDaysYmd(from, i);
      const dow = weekdayOf(date);
      const dayOverrides = overrides.filter((o: any) => o.override_date === date);
      const template = new Map(data.slots.filter((s) => s.day_of_week === dow && (!s.specific_date || s.specific_date === date)).map((s) => [s.id, s]));
      const live = slotsForDate(data.slots, overrides, dow, date).map((slot) => {
        const mod = dayOverrides.find((o: any) => o.override_type === "modified" && o.schedule_id === slot.id);
        const tpl = template.get(slot.id);
        const movedFrom = mod?.start_time && tpl && hm(mod.start_time) !== hm(tpl.start_time) ? hm(tpl.start_time) : undefined;
        return toSession(slot, date, specials, data.counts, capacityOn, coachMap, { movedFrom });
      });
      const cancelled = dayOverrides
        .filter((o: any) => (o.override_type === "cancelled" || o.is_cancelled) && o.schedule_id && template.has(o.schedule_id))
        .map((o: any) => toSession(template.get(o.schedule_id)!, date, specials, data.counts, capacityOn, coachMap, { cancelled: true }));
      out.set(date, [...live, ...cancelled].sort((a, b) => toMinutes(a.start) - toMinutes(b.start)));
    }
    return out;
  }, [slotsQ.data, overridesQ.data, specialsQ.data, from, days, capacityOn, coachMap]);

  /** For `loadFailed()` / `PortalLoadFailed`. */
  const queries = [slotsQ, overridesQ, specialsQ];
  return { byDate, isPending: slotsQ.isPending, queries };
}

// Home: the next few days with each session's standing for the selected member

export interface WeekSession extends TimetableSession {
  /** `plan` = a class the member's package does not list (Book reads it as "Not your plan"). */
  status: "open" | "booked" | "full" | "started" | "audience" | "plan";
}

export function usePortalWeekSessions(opts: {
  days?: number;
  audience: ProgramAudience;
  /** Who is looking: the class's age and gender settings decide which sessions are theirs. */
  person?: ClassJoinPerson;
  /** `${scheduleId}|${date}` of the member's own bookings. */
  bookedKeys: Set<string>;
  /** The active package's `class_access` (empty / null = every class). */
  classAccess?: string[] | null;
}) {
  const days = opts.days ?? 7;
  const today = todayJakartaYmd();
  const { byDate, isPending, queries } = useTimetable(today, days);

  const sessions = useMemo<WeekSession[]>(() => {
    const now = nowJakartaMinutes();
    const out: WeekSession[] = [];
    for (let i = 0; i < days; i += 1) {
      const date = addDaysYmd(today, i);
      for (const s of byDate.get(date) ?? []) {
        if (s.cancelled) continue;
        let status: WeekSession["status"] = "open";
        if (opts.bookedKeys.has(s.key)) status = "booked";
        else if (date === today && toMinutes(s.start) <= now) status = "started";
        else if ((!s.isOpen || s.specialRule) && (opts.person
          ? sessionFitCheck([s.joinRule, s.specialRule], opts.person, date) !== null
          : opts.audience === "kids" ? !s.isKids : s.isKids)) status = "audience";
        else if (!planListsClass(opts.classAccess, s.classId)) status = "plan";
        else if (s.capacity > 0 && s.booked >= s.capacity) status = "full";
        out.push({ ...s, status });
      }
    }
    return out;
  }, [byDate, days, today, opts.bookedKeys, opts.audience, opts.person, opts.classAccess]);

  return { sessions, isPending, queries };
}

/** "6 of 20 spots left", or "No spot limit" while capacity is unlimited. */
export function spotsLine(s: Pick<TimetableSession, "capacity" | "booked">): string {
  if (!s.capacity) return "No spot limit";
  const left = Math.max(0, s.capacity - s.booked);
  return left === 0 ? "Class is full" : `${left} of ${s.capacity} spots left`;
}
