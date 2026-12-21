import { mergeWithOverrides, overrideCancels, type ScheduleOverride, type ScheduleSlot } from "@/components/admin/schedule/schedule-utils";
import { parseYmd } from "@/lib/format";
import { addDaysYmd } from "@/lib/portalFormat";

/**
 * The session coach: who teaches one session - the coaches set for that
 * date if it was changed, otherwise the weekly slot's coaches - decided by coach id.
 * Coach Detail and the Bookings coach drawer read a coach's classes through this. Never go by the
 * slot's *current* coach: a coach who took over a slot would inherit its history.
 *
 * The booking's `coach_name_snapshot` is read only for a date before
 * `past_data_freeze_from` that has no change row. From that date on, every change of a
 * weekly slot's coach writes a change row for each session already started, so a date
 * without one still has the slot's coach - and the snapshot can be wrong there: it keeps the coach of the moment the member booked. Before that date nothing
 * was written, and the snapshot (its names matched to coach ids) is the only record.
 */

export interface SessionCoaches {
  coach_id: string | null;
  extra_coach_ids?: string[] | null;
}

export interface SessionDateChange extends SessionCoaches {
  override_type: string;
  is_cancelled: boolean | null;
}

const coachesOf = (s: SessionCoaches): string[] =>
  [s.coach_id, ...(s.extra_coach_ids ?? [])].filter((id): id is string => !!id);

/**
 * The coaches of one session: those planned for it (that date's change, else the coaches
 * the booking recorded when given, else the weekly slot) plus any coach who checked in to
 * it. A cancelled date was planned for nobody, but a coach who still checked in taught it.
 */
export function sessionCoachIds(
  slot: SessionCoaches | null | undefined,
  change: SessionDateChange | null | undefined,
  checkedInCoachIds: readonly string[] = [],
  recordedCoachIds: readonly string[] | null = null,
): string[] {
  const planned = change
    ? (overrideCancels(change) ? [] : coachesOf(change))
    : recordedCoachIds?.length ? recordedCoachIds : slot ? coachesOf(slot) : [];
  return [...new Set([...planned, ...checkedInCoachIds])];
}

/**
 * The coach ids a `coach_name_snapshot` names ("Dimas · Tara", matched without regard to
 * case), or null when any name matches no coach or more than one - then the snapshot
 * proves nothing and the weekly slot decides.
 */
export function coachIdsFromSnapshot(
  snapshot: string | null | undefined,
  coaches: readonly { id: string; full_name: string | null }[],
): string[] | null {
  const names = (snapshot ?? "").split(" · ").map((n) => n.trim().toLowerCase()).filter(Boolean);
  if (names.length === 0) return null;
  const ids: string[] = [];
  for (const name of names) {
    const matches = coaches.filter((c) => (c.full_name ?? "").trim().toLowerCase() === name);
    if (matches.length !== 1) return null;
    ids.push(matches[0].id);
  }
  return ids;
}

// Past sessions

export interface PastSessionSlot extends SessionCoaches {
  id: string;
  start_time: string | null;
  end_time: string | null;
  class_name: string | null;
  class_type: string | null;
  card_border_color: string | null;
}

export interface PastSessionChange extends SessionDateChange {
  schedule_id: string;
  override_date: string;
  start_time: string | null;
  end_time: string | null;
}

export interface PastSessionCheckIn {
  schedule_id: string;
  session_date: string;
  coach_id: string;
  class_name_snapshot: string | null;
}

export interface PastSessionBooking {
  schedule_id: string;
  booking_date: string;
  user_id: string | null;
  status: string;
  class_name_snapshot: string | null;
  class_time_snapshot: string | null;
  coach_name_snapshot?: string | null;
}

export interface CoachSession {
  booking_date: string;
  schedule_id: string;
  class_name: string;
  class_time: string;
  attended_count: number;
  total_count: number;
  class_type: string | null;
  card_border_color: string | null;
  /** The accounts booked in (not cancelled), newest booking first. */
  student_ids: string[];
}

const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");
const timeRange = (start: string | null | undefined, end: string | null | undefined) =>
  start ? (end ? `${hhmm(start)} - ${hhmm(end)}` : hhmm(start)) : "";

/**
 * The past sessions `coachId` was the session coach of, newest first, from the slots,
 * date changes, coach check-ins and (non-cancelled) bookings read for them. A session
 * the coach checked in to counts even when nobody booked it. `freezeFrom` is
 * `past_data_freeze_from()`; `coaches` (every coach, active or not) match a snapshot's
 * names to ids for the dates before it.
 */
export function coachPastSessions(
  coachId: string,
  input: {
    slots: readonly PastSessionSlot[];
    changes: readonly PastSessionChange[];
    checkIns: readonly PastSessionCheckIn[];
    bookings: readonly PastSessionBooking[];
    freezeFrom?: string | null;
    coaches?: readonly { id: string; full_name: string | null }[];
  },
): CoachSession[] {
  const key = (scheduleId: string, date: string) => `${date}__${scheduleId}`;
  const slotById = new Map(input.slots.map((s) => [s.id, s]));
  const changeByKey = new Map(input.changes.map((c) => [key(c.schedule_id, c.override_date), c]));
  const checkedIn = new Map<string, PastSessionCheckIn[]>();
  for (const c of input.checkIns) {
    const k = key(c.schedule_id, c.session_date);
    checkedIn.set(k, [...(checkedIn.get(k) ?? []), c]);
  }
  // Before the freeze start no change row was written, so the booking's snapshot is the record.
  const recorded = new Map<string, string[] | null>();
  if (input.freezeFrom && input.coaches?.length) {
    for (const b of input.bookings) {
      const k = key(b.schedule_id, b.booking_date);
      if (b.booking_date >= input.freezeFrom || changeByKey.has(k) || recorded.get(k)) continue;
      recorded.set(k, coachIdsFromSnapshot(b.coach_name_snapshot, input.coaches));
    }
  }

  const sessions = new Map<string, CoachSession>();
  const sessionFor = (scheduleId: string, date: string): CoachSession | null => {
    const k = key(scheduleId, date);
    const existing = sessions.get(k);
    if (existing) return existing;
    const slot = slotById.get(scheduleId);
    const change = changeByKey.get(k);
    const checkIns = checkedIn.get(k) ?? [];
    if (!sessionCoachIds(slot, change, checkIns.map((c) => c.coach_id), recorded.get(k) ?? null).includes(coachId)) return null;
    const session: CoachSession = {
      booking_date: date,
      schedule_id: scheduleId,
      class_name: slot?.class_name || checkIns[0]?.class_name_snapshot || "Class",
      class_time: change ? timeRange(change.start_time, change.end_time) : timeRange(slot?.start_time, slot?.end_time),
      attended_count: 0,
      total_count: 0,
      class_type: slot?.class_type ?? null,
      card_border_color: slot?.card_border_color ?? null,
      student_ids: [],
    };
    sessions.set(k, session);
    return session;
  };

  const newestFirst = [...input.bookings].sort((a, b) => b.booking_date.localeCompare(a.booking_date));
  for (const b of newestFirst) {
    if (b.status === "cancelled") continue;
    const session = sessionFor(b.schedule_id, b.booking_date);
    if (!session) continue;
    // The booking's own snapshot is what the member saw for that session.
    if (session.total_count === 0) {
      if (b.class_name_snapshot) session.class_name = b.class_name_snapshot;
      if (b.class_time_snapshot) session.class_time = b.class_time_snapshot;
    }
    session.total_count++;
    if (b.status === "attended") session.attended_count++;
    if (b.user_id && !session.student_ids.includes(b.user_id)) session.student_ids.push(b.user_id);
  }
  for (const c of input.checkIns) {
    if (c.coach_id === coachId) sessionFor(c.schedule_id, c.session_date);
  }

  return [...sessions.values()].sort(
    (a, b) => b.booking_date.localeCompare(a.booking_date) || b.class_time.localeCompare(a.class_time),
  );
}

// Coming sessions

export interface CoachUpcomingSession {
  date: string;
  /** The slot as it runs that date (date changes applied). */
  slot: ScheduleSlot;
  /** The weekly slot, or null for a one-time session or a class added for that date. */
  scheduleId: string | null;
  kind: "weekly" | "changed" | "one-time" | "cancelled";
}

/** How a coming session differs from the weekly schedule, as Coach Detail and the drawer word it. */
export const UPCOMING_KIND_LABEL: Record<CoachUpcomingSession["kind"], string> = {
  weekly: "Weekly",
  changed: "Changed for this date",
  "one-time": "One-time",
  cancelled: "Cancelled",
};

/**
 * The sessions `coachId` is the session coach of in the `days` days from `fromYmd`
 * (a Jakarta date): every weekly slot with that date's change folded in by
 * `mergeWithOverrides()` - the Schedule page's own rule - plus the one-time sessions.
 * `recurringSlots` must be the whole weekly schedule, not only this coach's slots: a date
 * change can hand someone else's slot to this coach.
 */
export function coachUpcomingSessions(
  coachId: string,
  input: {
    recurringSlots: ScheduleSlot[];
    overrides: ScheduleOverride[];
    oneTimeSlots: ScheduleSlot[];
    fromYmd: string;
    days: number;
  },
): CoachUpcomingSession[] {
  const teaches = (s: ScheduleSlot) => (s.coach_ids?.length ? s.coach_ids : coachesOf(s)).includes(coachId);
  const out: CoachUpcomingSession[] = [];

  // mergeWithOverrides() matches a slot to its date by weekday, so it is fed seven
  // consecutive days at a time.
  for (let offset = 0; offset < input.days; offset += 7) {
    const window = Array.from({ length: Math.min(7, input.days - offset) }, (_, i) => {
      const dateStr = addDaysYmd(input.fromYmd, offset + i);
      return { dow: parseYmd(dateStr).getDay(), dateStr };
    });
    const dateOf = new Map(window.map((d) => [d.dow, d.dateStr]));
    const inWindow = input.recurringSlots.filter((s) => dateOf.has(s.day_of_week));
    for (const slot of mergeWithOverrides(inWindow, input.overrides, window)) {
      const date = dateOf.get(slot.day_of_week);
      if (!date || !teaches(slot)) continue;
      const scheduleId = slot.override_type === "added" ? null : (slot.original_schedule_id ?? slot.id);
      const kind = slot.is_cancelled ? "cancelled" : slot.override_type === "added" ? "one-time" : slot.override_id ? "changed" : "weekly";
      out.push({ date, slot, scheduleId, kind });
    }
  }

  const lastYmd = addDaysYmd(input.fromYmd, input.days - 1);
  for (const slot of input.oneTimeSlots) {
    const date = slot.specific_date;
    if (!date || date < input.fromYmd || date > lastYmd || !teaches(slot)) continue;
    out.push({ date, slot, scheduleId: slot.id, kind: slot.is_cancelled ? "cancelled" : "one-time" });
  }

  return out.sort((a, b) => a.date.localeCompare(b.date) || hhmm(a.slot.start_time).localeCompare(hhmm(b.slot.start_time)));
}
