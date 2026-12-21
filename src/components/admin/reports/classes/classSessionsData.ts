import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages, fetchByIdChunks } from "@/lib/supabasePaging";
import { addDays, formatYmd, parseYmd, todayJakartaYmd, ymdInJakarta } from "@/lib/format";
import { isUnsettledBooking } from "@/lib/bookingStatus";
import { fetchCoachAccountIds, fetchStaffAccountIds } from "@/lib/staffAccounts";
import { nowJakartaMinutes, toMinutes } from "@/lib/portalFormat";
import { slotsForDate, type ScheduleSlot } from "@/services/schedule/publicSchedule";
import type { ReportRangePreset } from "@/types/report";
import type { RecordTarget } from "@/lib/recordLinks";

export type SessionRow = {
  key:         string;
  scheduleId:  string;
  bookingDate: string;
  startTime:   string;
  endTime:     string;
  classId:     string;
  className:   string;
  skillLevel:  string;
  coachIds:    string[];
  coachNames:  string[];
  capacity:    number;
  booked:      number;
  attended:    number;
  noShow:      number;
  cancelled:   number;
  /** Bookings of an ended session still waiting to be checked in or marked absent; 0 before it ends. */
  notCheckedIn: number;
  attPct:      number;
  capPct:      number;
};

/** The session a row stands for: Bookings on that date, its card selected. */
export const sessionRowTarget = (row: Pick<SessionRow, "bookingDate" | "scheduleId">): RecordTarget =>
  ({ type: "session", date: row.bookingDate, scheduleId: row.scheduleId });

export type SessionSortDir = "asc" | "desc";
export type SessionSortCol =
  | "date" | "time" | "class" | "level" | "coach"
  | "cap" | "booked" | "attended" | "noshow" | "cancelled"
  | "attPct" | "capPct";

export type SessionFilters = {
  filterClass: string;
  filterCoach: string;
  filterLevel: string;
};

export function formatSessionDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export function formatSessionTime(t: string): string {
  if (!t) return "—";
  const parts = t.split(":");
  return `${parts[0]}:${parts[1] ?? "00"}`;
}

/**
 * Whether a session is over: an earlier day, or today once its end time (WIB) has passed. Only
 * then does a booking still left `confirmed` mean staff have not processed it yet.
 */
export function sessionHasEnded(date: string, endTime: string | null, today: string, nowMinutes: number): boolean {
  if (date < today) return true;
  if (date > today || !endTime) return false;
  return toMinutes(endTime) <= nowMinutes;
}

/** URL param naming the session (`SessionRow.key`) the Per Session Report opens expanded; read once on mount. */
export const SESSION_URL_PARAM = "session";

/**
 * The Per Session Report for a custom range, through the params `useReportDateRange` reads.
 * With `sessionKey`, that session's row opens expanded (the Dashboard sessions card); with
 * `status`, the Status filter starts on it (the daily check-in alert builds the same URL in SQL).
 */
export function perSessionReportUrl(from: string, to: string, sessionKey?: string, status?: SessionStatusFilter): string {
  const params = new URLSearchParams({ reportRange: "custom", reportFrom: from, reportTo: to });
  if (sessionKey) params.set(SESSION_URL_PARAM, sessionKey);
  if (status) params.set(STATUS_URL_PARAM, status);
  return `/admin/reports/classes/sessions?${params.toString()}`;
}

/** The Per Session Report on a named period (e.g. `last_7_days` for the Dashboard card's Full report). */
export function perSessionReportPresetUrl(preset: Exclude<ReportRangePreset, "custom">): string {
  return `/admin/reports/classes/sessions?${new URLSearchParams({ reportRange: preset }).toString()}`;
}

/**
 * The recap period for days shown elsewhere (Bookings' week strip): the report lists only
 * sessions that have ended, so it ends on `to` or today, whichever is earlier, and covers at least
 * the 7 days before that, so a strip that starts today or lies in the future still opens a recap.
 */
export function recapRange(from: string, to: string, today: string): { from: string; to: string } {
  const end = to < today ? to : today;
  const weekStart = formatYmd(addDays(parseYmd(end), -6));
  return { from: from < weekStart ? from : weekStart, to: end };
}

/** How far back sessions with no booking are looked for (they are rebuilt from the timetable). */
export const EMPTY_SESSION_LOOKBACK_DAYS = 400;

const SCHEDULE_COLUMNS = "id, day_of_week, start_time, end_time, coach_id, extra_coach_ids, specific_date, created_at, class_id, classes(id, name, max_capacity, skill_level), coaches(id, name)";

type ScheduleRow = {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  coach_id: string | null;
  extra_coach_ids: string[] | null;
  specific_date: string | null;
  created_at: string | null;
  class_id: string | null;
  classes: { id: string; name: string; max_capacity: number | null; skill_level: string | null } | null;
  coaches: { id: string; name: string } | null;
};

export const addDaysYmd = (ymd: string, days: number) => {
  const [y, m, d] = ymd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
};
const weekdayOf = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // Sunday = 0, like class_schedule.day_of_week
};

/**
 * Sessions the timetable ran on past dates in the range, as `${scheduleId}__${date}` → the coach
 * that taught that date (an override's coach wins). Weekly slots repeat by weekday, a one-time
 * slot runs on its own date only, a date's cancelling override removes it, and a slot is never
 * counted before the day it was created. A session that has not finished yet is left out - it is
 * not "empty" - so today counts only the sessions whose end time (WIB) has passed, and later
 * days count nothing. A failed read rejects: a report must never show a failed load as "no
 * sessions".
 */
export async function fetchScheduledSessionDates(
  fromDate: string,
  toDate: string,
  schedules: ScheduleRow[],
): Promise<Map<string, { coachId: string | null }>> {
  const out = new Map<string, { coachId: string | null }>();
  const today = todayJakartaYmd();
  const nowMin = nowJakartaMinutes();
  const earliest = addDaysYmd(today, -EMPTY_SESSION_LOOKBACK_DAYS);
  const start = fromDate > earliest ? fromDate : earliest;
  const end = toDate < today ? toDate : today;
  if (start > end || schedules.length === 0) return out;

  // Page by page: the past-data freeze writes an override for every past date of
  // a changed slot, so a long range easily passes the API's per-request row limit.
  const overrides = await fetchAllPages((from, to) =>
    supabase
      .from("schedule_overrides")
      .select("id, schedule_id, override_date, override_type, is_cancelled, start_time, end_time, coach_id, extra_coach_ids, room, training_format, class_id")
      .gte("override_date", start)
      .lte("override_date", end)
      .order("id")
      .range(from, to),
  );

  // slotsForDate() folds a date's overrides in exactly as the public timetable does.
  const slots = schedules.map((s) => ({
    ...s,
    extra_coach_ids: s.extra_coach_ids ?? [],
    room: null,
    class: { id: s.class_id ?? "", name: s.classes?.name ?? "", class_type: "", category: null, max_capacity: null, description: null, skill_level: null, card_dot_color: null, card_border_color: null },
  })) as unknown as ScheduleSlot[];
  const createdOn = new Map(schedules.map((s) => [s.id, ymdInJakarta(s.created_at) || "0000-00-00"]));

  for (let date = start; date <= end; date = addDaysYmd(date, 1)) {
    for (const slot of slotsForDate(slots, overrides, weekdayOf(date), date)) {
      if (slot.id.startsWith("override-")) continue; // an added one-off has no schedule id to report on
      if ((createdOn.get(slot.id) ?? "") > date) continue;
      if (date === today && toMinutes(slot.end_time) > nowMin) continue; // still running or to come
      out.set(`${slot.id}__${date}`, { coachId: slot.coach_id ?? null });
    }
  }
  return out;
}

export type SessionBookingRow = {
  schedule_id: string | null;
  booking_date: string;
  status: string | null;
  user_id: string | null;
};

type SessionCounts = { scheduleId: string; bookingDate: string; booked: number; attended: number; noShow: number; cancelled: number; unsettled: number };

/**
 * Booking counts per session (`${scheduleId}__${date}`). A booking by an account in
 * `excludedUserIds` (staff that do not coach) counts nowhere, so Booked / Att. / No-show / Canc. /
 * not checked in agree with the attendee names, which leave staff out too
 * (`groupSessionAttendees()`). A child's booking has no `user_id` and always counts.
 */
export function countSessionBookings(
  bookings: SessionBookingRow[],
  excludedUserIds: ReadonlySet<string>,
): Record<string, SessionCounts> {
  const out: Record<string, SessionCounts> = {};
  for (const b of bookings) {
    if (!b.schedule_id) continue;
    if (b.user_id && excludedUserIds.has(b.user_id)) continue;
    const k = `${b.schedule_id}__${b.booking_date}`;
    if (!out[k]) out[k] = { scheduleId: b.schedule_id, bookingDate: b.booking_date, booked: 0, attended: 0, noShow: 0, cancelled: 0, unsettled: 0 };
    if (b.status === "cancelled") {
      out[k].cancelled++;
    } else {
      out[k].booked++;
      if (b.status === "attended" || b.status === "checked_in") out[k].attended++;
      if (b.status === "no_show") out[k].noShow++;
      if (isUnsettledBooking(b.status)) out[k].unsettled++;
    }
  }
  return out;
}

/** Every failed read rejects: the pages show an error with Try again, never "No sessions found". */
export async function fetchClassSessions(fromDate: string, toDate: string): Promise<SessionRow[]> {
  const [bookings, staff, coaches] = await Promise.all([
    // Page by page - the API stops at `max_rows` per request.
    fetchAllPages<SessionBookingRow>((from, to) =>
      supabase
        .from("bookings")
        .select("schedule_id, booking_date, status, user_id")
        .gte("booking_date", fromDate)
        .lte("booking_date", toDate)
        .order("id")
        .range(from, to),
    ),
    fetchStaffAccountIds(),
    fetchCoachAccountIds(),
  ]);
  // Staff are never members; a staff account that also coaches still counts where it trains.
  const notCounted = new Set([...staff].filter((id) => !coaches.has(id)));

  // Every live slot, so sessions that ran with nobody booked can be reported too.
  const [{ data: liveSchedules, error: liveError }, bookedSchedules] = await Promise.all([
    supabase.from("class_schedule").select(SCHEDULE_COLUMNS).eq("is_active", true).eq("is_cancelled", false),
    // The booked slots, in batches: a long id list in `.in()` makes a URL the server refuses.
    fetchByIdChunks(
      bookings.map((b) => b.schedule_id).filter((id): id is string => !!id),
      (chunk) => supabase.from("class_schedule").select(SCHEDULE_COLUMNS).in("id", chunk).order("id"),
    ),
  ]);
  if (liveError) throw liveError;
  const byId = new Map<string, ScheduleRow>();
  for (const s of [...((liveSchedules ?? []) as unknown as ScheduleRow[]), ...(bookedSchedules as unknown as ScheduleRow[])]) {
    byId.set(s.id, s);
  }
  const schedules = [...byId.values()];
  const scheduledDates = await fetchScheduledSessionDates(fromDate, toDate, (liveSchedules ?? []) as unknown as ScheduleRow[]);

  // Bulk-fetch names for all extra coach IDs across all schedules
  const allExtraIds = [...new Set((schedules ?? []).flatMap((s) => (s.extra_coach_ids as string[]) ?? []))];
  const extraCoachMap: Record<string, string> = {};
  if (allExtraIds.length > 0) {
    const { data: extraCoaches, error: extraError } = await supabase
      .from("coaches")
      .select("id, name")
      .in("id", allExtraIds);
    if (extraError) throw extraError;
    for (const c of extraCoaches ?? []) extraCoachMap[c.id] = c.name;
  }

  type SchedInfo = {
    startTime:  string;
    endTime:    string;
    classId:    string;
    className:  string;
    skillLevel: string;
    coachIds:   string[];
    coachNames: string[];
    capacity:   number;
  };
  const schedMap: Record<string, SchedInfo> = {};
  for (const s of schedules ?? []) {
    // `max_capacity` is what the Class Manager edits (0 = unlimited); `classes.capacity` is an unused legacy column.
    const cls      = s.classes as { id: string; name: string; max_capacity: number | null; skill_level: string | null } | null;
    const coach    = s.coaches as { id: string; name: string } | null;
    const extraIds = (s.extra_coach_ids as string[]) ?? [];
    const coachIds   = coach ? [coach.id,   ...extraIds]                                       : extraIds;
    const coachNames = coach ? [coach.name, ...extraIds.map((id) => extraCoachMap[id]).filter(Boolean)] : extraIds.map((id) => extraCoachMap[id]).filter(Boolean);
    schedMap[s.id as string] = {
      startTime:  s.start_time     as string,
      endTime:    s.end_time       as string,
      classId:    cls?.id          ?? "",
      className:  cls?.name        ?? "Special Class",
      skillLevel: cls?.skill_level ?? "",
      coachIds:   coachIds.length   > 0 ? coachIds   : [""],
      coachNames: coachNames.length > 0 ? coachNames : ["Unknown"],
      capacity:   cls?.max_capacity ?? 0,
    };
  }

  const sessMap = countSessionBookings(bookings, notCounted);
  // Sessions the timetable ran with no booking at all (or only staff bookings).
  for (const k of scheduledDates.keys()) {
    if (sessMap[k]) continue;
    const [scheduleId, bookingDate] = k.split("__");
    sessMap[k] = { scheduleId, bookingDate, booked: 0, attended: 0, noShow: 0, cancelled: 0, unsettled: 0 };
  }

  const today = todayJakartaYmd();
  const nowMin = nowJakartaMinutes();
  return Object.entries(sessMap)
    .map(([k, s]) => {
      const info = schedMap[s.scheduleId];
      if (!info) return null;
      return {
        key:         k,
        scheduleId:  s.scheduleId,
        bookingDate: s.bookingDate,
        startTime:   info.startTime,
        endTime:     info.endTime,
        classId:     info.classId,
        className:   info.className,
        skillLevel:  info.skillLevel,
        coachIds:    info.coachIds,
        coachNames:  info.coachNames,
        capacity:    info.capacity,
        booked:      s.booked,
        attended:    s.attended,
        noShow:      s.noShow,
        cancelled:   s.cancelled,
        notCheckedIn: sessionHasEnded(s.bookingDate, info.endTime, today, nowMin) ? s.unsettled : 0,
        attPct:      s.booked > 0 ? (s.attended / s.booked) * 100 : 0,
        capPct:      info.capacity > 0 ? (s.booked / info.capacity) * 100 : 0,
      } satisfies SessionRow;
    })
    .filter((r): r is SessionRow => r !== null)
    .sort((a, b) => a.bookingDate.localeCompare(b.bookingDate) || a.startTime.localeCompare(b.startTime));
}

/**
 * A session the recap hides by default: nobody attended **and** nothing is left to process. One
 * whose bookings are still waiting to be checked in stays listed, so they are not forgotten.
 */
export const isEmptySession = (s: Pick<SessionRow, "attended" | "notCheckedIn">) => s.attended === 0 && s.notCheckedIn === 0;

/**
 * The recap's own session states, for the Status filter and the KPI tiles that set it
 * (Bookings → With bookings, Attended → Attended, No-shows → With no-shows). They overlap on
 * purpose: a session with 5 attended and 1 booking still waiting is both *Attended* and *Needs
 * check-in*, and *Needs check-in* is the daily to-do the check-in alert links to.
 */
export const SESSION_STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  { value: "booked", label: "With bookings" },
  { value: "attended", label: "Attended" },
  { value: "no_shows", label: "With no-shows" },
  { value: "needs_check_in", label: "Needs check-in" },
  { value: "empty", label: "Empty" },
] as const;
export type SessionStatusFilter = (typeof SESSION_STATUS_OPTIONS)[number]["value"];

/** URL param carrying the Status filter (`?status=needs_check_in`), read once on mount. */
export const STATUS_URL_PARAM = "status";

export function parseSessionStatus(value: string | null | undefined): SessionStatusFilter {
  return SESSION_STATUS_OPTIONS.some((o) => o.value === value) ? (value as SessionStatusFilter) : "all";
}

type StatusFields = Pick<SessionRow, "booked" | "attended" | "noShow" | "notCheckedIn">;

export function sessionMatchesStatus(s: StatusFields, status: SessionStatusFilter): boolean {
  switch (status) {
    case "booked":         return s.booked > 0;
    case "no_shows":       return s.noShow > 0;
    case "attended":       return s.attended > 0;
    case "needs_check_in": return s.notCheckedIn > 0;
    case "empty":          return isEmptySession(s);
    default:               return true;
  }
}

/**
 * The sessions the table (and the file's Sessions / Attendance tables) list. With no status
 * chosen, *Show empty sessions* decides; a chosen status lists exactly its sessions - *Empty*
 * lists the empty ones even with the switch off.
 */
export function listedSessions<T extends StatusFields>(
  sessions: T[],
  status: SessionStatusFilter,
  showEmpty: boolean,
): T[] {
  if (status === "all") return showEmpty ? sessions : sessions.filter((s) => !isEmptySession(s));
  return sessions.filter((s) => sessionMatchesStatus(s, status));
}

// Pure filter + sort

export function filterClassSessions(rows: SessionRow[], { filterClass, filterCoach, filterLevel }: SessionFilters): SessionRow[] {
  return rows.filter(
    (s) =>
      (filterClass === "all" || s.className === filterClass) &&
      (filterCoach === "all" || s.coachNames.includes(filterCoach)) &&
      (filterLevel === "all" || s.skillLevel === filterLevel),
  );
}

export function sortClassSessions(rows: SessionRow[], sortCol: SessionSortCol, sortDir: SessionSortDir): SessionRow[] {
  return [...rows].sort((a, b) => {
    let cmp = 0;
    switch (sortCol) {
      case "date":      cmp = a.bookingDate.localeCompare(b.bookingDate) || a.startTime.localeCompare(b.startTime); break;
      case "time":      cmp = a.startTime.localeCompare(b.startTime); break;
      case "class":     cmp = a.className.localeCompare(b.className); break;
      case "level":     cmp = a.skillLevel.localeCompare(b.skillLevel); break;
      case "coach":     cmp = (a.coachNames[0] ?? "").localeCompare(b.coachNames[0] ?? ""); break;
      case "cap":       cmp = a.capacity - b.capacity; break;
      case "booked":    cmp = a.booked - b.booked; break;
      case "attended":  cmp = a.attended - b.attended; break;
      case "noshow":    cmp = a.noShow - b.noShow; break;
      case "cancelled": cmp = a.cancelled - b.cancelled; break;
      case "attPct":    cmp = a.attPct - b.attPct; break;
      case "capPct":    cmp = a.capPct - b.capPct; break;
    }
    return sortDir === "asc" ? cmp : -cmp;
  });
}
