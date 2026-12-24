// Types, constants and pure helpers for the Bookings page (no React or component state).
import { BELT_COLOR_ORDER, beltName, normalizeBelt, type BeltColor } from "@/lib/beltUtils";
import { addDays, formatYmd, parseYmd, todayJakartaYmd } from "@/lib/format";
import { fromMinutes, nowJakartaMinutes, toMinutes } from "@/lib/portalFormat";
import { sessionTiming, type SessionTiming } from "@/lib/sessionTiming";
import { childOfMemberFilter, peopleOfMemberFilter } from "@/lib/memberFilter";
import { CANCEL_CUTOFF_HOURS } from "@/services/bookings/memberBookingService";
import { CHILD_NAME_FALLBACK, type ChildBooker } from "@/services/bookings/childBookers";
import type { CancelKind } from "@/lib/cancelReasons";
import { specialBookingLine, type SpecialClassKind } from "@/lib/specialClasses";

/**
 * A child's booking row as staff see it: the child's full name, the Child flag and
 * the guardian. A child has no email or phone of its own, so those stay empty (the guardian line
 * takes the email's place under the name). An account's own booking is returned unchanged.
 */
export function withChildBooker<R extends Pick<BookingRow, "user_id" | "member_id" | "user_name" | "user_email" | "user_phone">>(
  row: R,
  children: ReadonlyMap<string, ChildBooker>,
): R & Pick<BookingRow, "is_child" | "guardian_name" | "guardian_account_id"> {
  if (row.user_id || !row.member_id) return { ...row, is_child: false, guardian_name: null, guardian_account_id: null };
  const child = children.get(row.member_id);
  return {
    ...row,
    user_name: child?.fullName ?? CHILD_NAME_FALLBACK,
    user_email: "",
    user_phone: "",
    is_child: true,
    guardian_name: child?.guardianName ?? null,
    guardian_account_id: child?.guardianAccountId ?? null,
  };
}

const CHILD_PERSON_PREFIX = "member:";

/** One person among booking rows: the account, or the child member (who has no account). */
export const bookingPersonKey = (row: Pick<BookingRow, "user_id" | "member_id">): string =>
  row.user_id || (row.member_id ? `${CHILD_PERSON_PREFIX}${row.member_id}` : "");

/** What the member drawer loads for a `bookingPersonKey()`: an account id, or a child member. */
export const quickViewTarget = (personKey: string): string | { memberId: string } =>
  personKey.startsWith(CHILD_PERSON_PREFIX) ? { memberId: personKey.slice(CHILD_PERSON_PREFIX.length) } : personKey;

/** The id Member Detail opens for a `bookingPersonKey()`: the account, or a child's `members.id`, as reports open it. */
export const memberPageId = (personKey: string): string =>
  personKey.startsWith(CHILD_PERSON_PREFIX) ? personKey.slice(CHILD_PERSON_PREFIX.length) : personKey;

/** Member Detail for a `bookingPersonKey()`. */
export const memberDetailPath = (personKey: string): string => `/admin/members/${memberPageId(personKey)}`;

/** The grey line under a name in the Bookings tables: the email, or for a child "Guardian: <name>". */
export function memberSubline(row: Pick<BookingRow, "user_email" | "is_child" | "guardian_name">): string {
  if (row.is_child) return row.guardian_name ? `Guardian: ${row.guardian_name}` : "Guardian: —";
  return row.user_email || "—";
}

/** Whether a booking row matches the search box (`q` already lower-case): the name, the email, or a child's guardian. */
export function bookingRowMatchesSearch(row: Pick<BookingRow, "user_name" | "user_email" | "guardian_name">, q: string): boolean {
  if (!q) return true;
  return (
    row.user_name.toLowerCase().includes(q) ||
    row.user_email.toLowerCase().includes(q) ||
    (row.guardian_name ?? "").toLowerCase().includes(q)
  );
}

export type BookingView = "by_class" | "full_list" | "coach_stats";
export type DatePreset = "today" | "yesterday" | "tomorrow" | "this_week" | "this_month" | "all_time" | "custom";
export type StatusFilter = "all" | "active_only" | "not_checked_in" | "checked_in" | "cancelled";
export type TypeFilter = "all" | "gi" | "no_gi" | "kids" | "women" | "open_mat" | "community" | "unknown";
export type BeltFilter = "all" | BeltColor | "unknown";
export type BookingSourceFilter = "all" | "manual" | "self";
export type SortDir = "asc" | "desc";

export interface CoachStat {
  coach_name: string;
  total_occurrences: number;
  total_bookings: number;
  total_attended: number;
  total_no_show: number;
  avg_fill_rate: number | null;
  check_in_rate: number | null;
  no_show_rate: number | null;
}

export interface BookingRow {
  id: string;
  user_id: string;
  /** The child member a booking is for (a child's booking carries only this); the adult's own record otherwise. */
  member_id?: string | null;
  class_id: string | null;
  schedule_id: string | null;
  booking_date: string;
  status: string;
  is_manual: boolean;
  created_at: string | null;
  checked_in_at: string | null;
  user_name: string;
  user_email: string;
  user_phone: string;
  user_belt_rank: string | null;
  user_belt_stripes: number | null;
  class_name: string;
  class_day: string;
  class_time: string;
  class_type: string;
  class_capacity: number | null;
  class_dot_color: string | null;
  class_border_color: string | null;
  coach_name: string;
  booked_by_name: string | null;
  /** This member also coaches here (`coaches.user_id` + `is_active`). */
  is_coach: boolean;
  /** A child member's booking (`member_id` only, no login) - shown with `ChildChip` and the guardian. */
  is_child?: boolean;
  /** The child's guardian, named under the child (`fetchChildBookers()`); null for an account's own booking. */
  guardian_name?: string | null;
  guardian_account_id?: string | null;
  expiry_warning: boolean;
  sessions_remaining: number | null;
  /**
   * The last cancel was late - kept after a re-book. Shown as **Late Cancel** only
   * through `isLateCancellation(row)`, i.e. while the row is cancelled; the history marks it either way.
   */
  late_cancel: boolean;
  notes: string | null;
}

/**
 * The special class on one session (`special_classes`, Schedule Manager): a guest coach's
 * Class Takeover of a weekly slot, or a seminar on a one-time slot of its own. The Bookings
 * cards show its label tag and title; the coach line already carries the guest coach.
 */
export interface SessionSpecial {
  /** The row's own label ("Class Takeover", "Seminar"), already through `specialDisplayLabel()`. */
  label: string;
  title: string;
  kind: SpecialClassKind;
  /** The typed guest coach, when there is one. */
  guest_coach: string | null;
}

export interface ScheduledOccurrence {
  key: string;
  schedule_id: string | null;
  /** NULL for a session rebuilt from coach check-ins whose class was deleted. */
  class_id: string | null;
  occurrence_date: string;
  class_name: string;
  class_day: string;
  class_time: string;
  class_type: string;
  class_capacity: number | null;
  class_dot_color: string | null;
  class_border_color: string | null;
  coach_name: string;
  /** A class added for this date only as an old `added` override (no slot to book). */
  override_id?: string | null;
  /** A one-time slot: the class runs on this date only. */
  one_time?: boolean;
  /** The special class running on this session that date, if any. */
  special?: SessionSpecial | null;
}

export type BookingData = {
  bookings: BookingRow[];
  scheduledOccurrences: ScheduledOccurrence[];
  attendance30d: Record<string, { attended: number; total: number }>;
  /** Card keys of sessions whose slot was deleted but that still hold coach check-ins. */
  orphanCheckInKeys: string[];
};

/** "HH:MM" of an instant, in Asia/Jakarta. */
export const jakartaClock = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

export type ClassGroup = {
  key: string;
  occurrence_date: string;
  schedule_id: string | null;
  class_id: string | null;
  class_name: string;
  class_day: string;
  class_time: string;
  class_type: string;
  type_group: TypeFilter;
  coach_name: string;
  capacity: number;
  booked: number;
  fillRate: number;
  pendingCount: number;
  bookings: BookingRow[];
  borderColor: string;
  dotColor: string;
  /** The slot is gone but coach check-ins were recorded for this session. */
  has_recorded_check_ins?: boolean;
  /** See ScheduledOccurrence. */
  override_id?: string | null;
  one_time?: boolean;
  special?: SessionSpecial | null;
};

/** The name a By Class card and its panel show: a special class's title, else the class name. */
export const classGroupHeading = (group: Pick<ClassGroup, "class_name" | "special">): string =>
  group.special?.title?.trim() || group.class_name;

/**
 * The line under a special class's name - "Takes over All Level", "Books as Adults Gi",
 * "Open to everyone" - so the class members book stays visible once the title replaces it.
 * Null for an ordinary session.
 */
export const classGroupSpecialLine = (group: Pick<ClassGroup, "class_id" | "class_name" | "special">): string | null => {
  if (!group.special) return null;
  // An open session has no class: its card is named after the special itself, so anyone books it.
  return specialBookingLine(group.special.kind, group.class_id ? group.class_name : null);
};

/**
  * How a By Class card states its capacity. Only an Open Mat class reads "Open mat · unlimited"; any
  * other class without a limit (capacity 0, or the Capacity limits switch off) reads "No capacity
  * limit"; the rest show the fill bar.
 */
export type ClassGroupCapacity = "open_mat" | "no_limit" | "limited";

export const classGroupCapacity = (group: Pick<ClassGroup, "type_group" | "capacity">): ClassGroupCapacity => {
  if (group.type_group === "open_mat") return "open_mat";
  return group.capacity > 0 ? "limited" : "no_limit";
};

export const OPEN_MAT_CAPACITY_LABEL = "Open mat · unlimited";
export const NO_CAPACITY_LIMIT_LABEL = "No capacity limit";

/** The card's capacity line; null when the fill bar is shown instead. */
export const classGroupCapacityLabel = (capacity: ClassGroupCapacity): string | null =>
  capacity === "open_mat" ? OPEN_MAT_CAPACITY_LABEL : capacity === "no_limit" ? NO_CAPACITY_LIMIT_LABEL : null;

/** The panel's attendance line: "6 booked · open mat", "6 booked · no capacity limit", "6/20 · 30%". */
export function classGroupAttendanceLine(group: Pick<ClassGroup, "type_group" | "capacity" | "booked" | "fillRate">): string {
  const capacity = classGroupCapacity(group);
  if (capacity === "open_mat") return `${group.booked} booked · open mat`;
  if (capacity === "no_limit") return `${group.booked} booked · no capacity limit`;
  return `${group.booked}/${group.capacity} · ${group.fillRate}%`;
}

export const HEX_COLOR_REGEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/**
 * An admin may still cancel inside the member cutoff, but the cancellation then counts as late
 * (`late_cancel`, "Late Cancel" badge, the admins' *Late Cancellation* notification). It is the
  * member cutoff itself - one constant, so the two lines cannot drift.
 */
export const LATE_CANCEL_HOURS = CANCEL_CUTOFF_HOURS;

// Returns true when the cancellation happens within LATE_CANCEL_HOURS of class start (or after
// it started). The session time is Asia/Jakarta wall-clock, whatever the admin's browser zone is.
// classTime format: "HH:MM - HH:MM"
export function computeLateCancelFlag(bookingDate: string, classTime: string, now: number = Date.now()): boolean {
  const startPart = classTime.split("-")[0].trim();
  if (!startPart || !/^\d{2}:\d{2}$/.test(startPart)) return false;
  const classStart = Date.parse(`${bookingDate}T${startPart}:00+07:00`);
  if (Number.isNaN(classStart)) return false;
  return now >= classStart - LATE_CANCEL_HOURS * 3600_000;
}

/**
 * A staff cancel is late only when the member asked for it within LATE_CANCEL_HOURS of the start -
 * an Academy decision never is. `admin_cancel_bookings` applies the same rule and
 * writes the flag; the dialog's warning and the optimistic row read this.
 */
export function staffCancelIsLate(kind: CancelKind | null, bookingDate: string, classTime: string, now: number = Date.now()): boolean {
  return kind === "member_request" && computeLateCancelFlag(bookingDate, classTime, now);
}

/**
  * Staff check members in from the class start; `guard_booking_user_update` raises this message
  * for the same case. An unknown start time opens at the start of the day, as there.
 */
export const ADMIN_CHECK_IN_NOT_OPEN_MESSAGE = "Check-in opens when the class starts.";

const classStartPart = (classTime: string | null | undefined) => {
  const start = (classTime || "").split("-")[0].trim();
  return /^\d{1,2}:\d{2}/.test(start) ? start.slice(0, 5) : null;
};

export function adminCheckInOpen(
  bookingDate: string,
  classTime: string | null | undefined,
  today: string = todayJakartaYmd(),
  nowMinutes: number = nowJakartaMinutes(),
): boolean {
  if (bookingDate < today) return true;
  if (bookingDate > today) return false;
  const start = classStartPart(classTime);
  return !start || nowMinutes >= toMinutes(start);
}

/**
 * A Bookings card's In progress / Ended chip, on the Jakarta clock - so *In progress*
 * appears exactly when `adminCheckInOpen()` lets staff check members in.
 */
export function classGroupTiming(
  occurrenceDate: string,
  classTime: string | null | undefined,
  today: string = todayJakartaYmd(),
  nowMinutes: number = nowJakartaMinutes(),
): SessionTiming {
  const [start = "", end = ""] = (classTime || "").split(" - ").map((part) => part.trim());
  return sessionTiming(occurrenceDate, start, end, today, fromMinutes(nowMinutes));
}

/** "Check-in opens at 18:30" today, "Check-in opens on Wed, Oct 01, 2026 at 18:30" later. */
export function adminCheckInOpensLine(
  bookingDate: string,
  classTime: string | null | undefined,
  today: string = todayJakartaYmd(),
): string {
  const start = classStartPart(classTime);
  const at = start ? ` at ${start}` : "";
  return bookingDate === today ? `Check-in opens${at || " when the class starts"}` : `Check-in opens on ${formatHeaderDate(bookingDate)}${at}`;
}

/**
 * The "30d Att." column: the last 30 days ending today (Asia/Jakarta), whatever date or week the
 * admin is looking at - so a week still to come never counts its bookings as missed.
 */
export const ATTENDANCE_WINDOW_DAYS = 30;

export function attendanceWindow(today: string = todayJakartaYmd()): { from: string; to: string } {
  return { from: formatYmd(addDays(parseYmd(today), -(ATTENDANCE_WINDOW_DAYS - 1))), to: today };
}

const classEndPart = (classTime: string | null | undefined) => {
  const end = (classTime || "").split("-")[1]?.trim() ?? "";
  return /^\d{1,2}:\d{2}/.test(end) ? end.slice(0, 5) : null;
};

/** A session counts once it is over: an earlier date, or today after its end time (unknown end = not yet). */
export function sessionHasEnded(
  bookingDate: string,
  classTime: string | null | undefined,
  today: string = todayJakartaYmd(),
  nowMinutes: number = nowJakartaMinutes(),
): boolean {
  if (bookingDate < today) return true;
  if (bookingDate > today) return false;
  const end = classEndPart(classTime);
  return !!end && nowMinutes >= toMinutes(end);
}

/** Per member: attended / total of the window's ended sessions; a cancelled booking is not counted. */
export function buildAttendance30d(
  rows: { user_id: string; booking_date: string; status: string | null; class_time_snapshot?: string | null }[],
  today: string = todayJakartaYmd(),
  nowMinutes: number = nowJakartaMinutes(),
): Record<string, { attended: number; total: number }> {
  const { from } = attendanceWindow(today);
  const map: Record<string, { attended: number; total: number }> = {};
  for (const row of rows) {
    if (!row.user_id || row.booking_date < from) continue;
    if (!sessionHasEnded(row.booking_date, row.class_time_snapshot, today, nowMinutes)) continue;
    const status = toStatus(row.status);
    if (status === "cancelled") continue;
    const entry = (map[row.user_id] ??= { attended: 0, total: 0 });
    entry.total += 1;
    if (status === "attended") entry.attended += 1;
  }
  return map;
}

export const normalizeText = (value?: string | null) => (value || "").toLowerCase().trim();
export const toStatus = (value?: string | null) => normalizeText(value || "confirmed");

export const statusBucket = (status?: string | null): StatusFilter | "other" => {
  const s = toStatus(status);
  if (s === "attended") return "checked_in";
  if (s === "waiting" || s === "pending" || s === "confirmed") return "not_checked_in";
  if (s === "no_show" || s === "cancelled") return "cancelled";
  return "other";
};

/**
 * The page's status filter on one booking: `active_only` keeps everything but a cancellation
 * (the TOTAL stat), the other values a `statusBucket`. Ask counts with it too.
 */
export const bookingMatchesStatus = (status: string | null | undefined, filter: StatusFilter): boolean => {
  if (filter === "all") return true;
  if (filter === "active_only") return toStatus(status) !== "cancelled";
  return statusBucket(status) === filter;
};

/** `?status=` on Bookings (Ask's Quick answers open the Full List with it). */
const URL_STATUS_FILTERS: readonly StatusFilter[] = ["active_only", "not_checked_in", "checked_in", "cancelled"];
export const statusFilterFromUrl = (value: string | null): StatusFilter =>
  URL_STATUS_FILTERS.includes(value as StatusFilter) ? (value as StatusFilter) : "all";

export const statusLabel = (status?: string | null) => {
  const s = toStatus(status);
  if (s === "attended") return "Checked In";
  if (s === "no_show") return "Absent";
  if (s === "cancelled") return "Cancelled";
  return "Not Yet Check In";
};

export const inferTypeGroup = (classType: string, className?: string): TypeFilter => {
  const value = normalizeText(classType);
  const name = normalizeText(className);

  if (name.includes("open mat") || value.includes("open")) return "open_mat";
  if (name.includes("community") || value.includes("community")) return "community";
  if (!value && !name) return "unknown";
  if (value.includes("kids")) return "kids";
  if (value.includes("women") || value.includes("female")) return "women";
  if (value.includes("no_gi") || value.includes("no-gi") || value.includes("nogi")) return "no_gi";
  if (value.includes("gi")) return "gi";
  return "unknown";
};

export const typeLabel = (type: TypeFilter) => {
  if (type === "gi") return "Gi";
  if (type === "no_gi") return "No-Gi";
  if (type === "kids") return "Kids";
  if (type === "women") return "Women's";
  if (type === "open_mat") return "Open Mat";
  if (type === "community") return "Community";
  if (type === "unknown") return "Unknown";
  return "All Types";
};

export const typeGroupColors = (type: TypeFilter) => {
  if (type === "no_gi") return { bg: "bg-blue-500/10", border: "border-blue-500/40", bar: "bg-blue-500" };
  if (type === "kids") return { bg: "bg-purple-500/10", border: "border-purple-500/40", bar: "bg-purple-500" };
  if (type === "women") return { bg: "bg-rose-500/10", border: "border-rose-500/40", bar: "bg-rose-500" };
  if (type === "open_mat") return { bg: "bg-red-500/10", border: "border-red-500/40", bar: "bg-red-500" };
  if (type === "community") return { bg: "bg-teal-500/10", border: "border-teal-500/40", bar: "bg-teal-500" };
  return { bg: "bg-accent/10", border: "border-accent/40", bar: "bg-accent" };
};

export const beltKey = (belt?: string | null): BeltFilter => {
  const b = normalizeText(belt);
  if (!b) return "unknown";
  // Any of the nine colour words; the full key (a bar belt such as grey_white too) is read by normalizeBelt.
  if (!/white|gr[ae]y|yellow|orange|green|blue|purple|brown|black/.test(b)) return "unknown";
  return normalizeBelt(belt);
};

export const beltLabel = (belt?: string | null) => {
  const key = beltKey(belt);
  if (key === "unknown" || key === "all") return "Unknown";
  return beltName(key);
};

export const resolveColor = (customColor: string | null | undefined, fallbackColor: string) => {
  if (customColor && HEX_COLOR_REGEX.test(customColor)) return customColor;
  return fallbackColor;
};

export const inferDefaultClassColors = (classType?: string | null, className?: string | null) => {
  const type = normalizeText(classType);
  const name = normalizeText(className);

  if (name.includes("community")) return { dot: "#14b8a6", border: "#14b8a6" };
  if (name.includes("private") || type.includes("private")) return { dot: "#f43f5e", border: "#f43f5e" };
  if (name.includes("open mat") || type.includes("open")) return { dot: "#f59e0b", border: "#f59e0b" };
  if ((name.includes("kid") || type.includes("kid")) && (name.includes("no-gi") || name.includes("nogi") || type.includes("no_gi") || type.includes("nogi"))) {
    return { dot: "#a855f7", border: "#a855f7" };
  }
  if (name.includes("kid") || type.includes("kid")) return { dot: "#3b82f6", border: "#3b82f6" };
  if (name.includes("women") || type.includes("women")) return { dot: "#ec4899", border: "#ec4899" };
  if (name.includes("no-gi") || name.includes("nogi") || type.includes("no_gi") || type.includes("nogi")) return { dot: "#ffffff", border: "#ffffff" };
  return { dot: "#95d5b2", border: "#95d5b2" };
};

export const BELT_SORT_ORDER = {
  all: -1,
  ...Object.fromEntries(BELT_COLOR_ORDER.map((c, i) => [c, i])),
  unknown: BELT_COLOR_ORDER.length,
} as Record<BeltFilter, number>;
export const STATUS_SORT_ORDER: Record<string, number> = { not_checked_in: 0, checked_in: 1, cancelled: 2, other: 3 };

export const matchesCoachFilter = (coachNameStr: string, filter: string): boolean => {
  if (!filter || filter === "all") return true;
  return (coachNameStr?.trim() || "Unassigned") === filter;
};

/** The Full List's filters; "all" (or left out) keeps every row. */
export interface FullListFilters {
  search?: string;
  status?: StatusFilter;
  coach?: string;
  /** The **Class** filter: a class name, as `row.class_name`. */
  type?: string;
  belt?: BeltFilter;
  source?: BookingSourceFilter;
  /** The **Day** filter: the booking's weekday, Sunday = "0" as `class_schedule.day_of_week`. */
  day?: string;
  /** The **Start time** filter: the class's start hour, "07"–"21". */
  hour?: string;
  /** One person (`?member=`): an account id, or `child:<member id>`; an adult with their children joined by commas. */
  member?: string;
}

/**
 * The booking is that person's (`memberFilterValue`): a child's booking carries the child's `member_id`;
 * an adult's carries their `user_id`. An adult with their children
 * keeps the bookings of any of them.
 */
export const bookingForMember = (row: Pick<BookingRow, "user_id" | "member_id">, member: string) =>
  peopleOfMemberFilter(member).some((one) => {
    const child = childOfMemberFilter(one);
    return child ? row.member_id === child : row.user_id === one;
  });

/** The Day filter's choices, Monday first; the value is the weekday with Sunday = 0. */
export const WEEKDAY_OPTIONS = [
  { value: "1", label: "Monday" },
  { value: "2", label: "Tuesday" },
  { value: "3", label: "Wednesday" },
  { value: "4", label: "Thursday" },
  { value: "5", label: "Friday" },
  { value: "6", label: "Saturday" },
  { value: "0", label: "Sunday" },
] as const;

/** The booking's weekday, Sunday = "0" (the date's own day, as `class_schedule.day_of_week`). */
export const bookingWeekday = (row: Pick<BookingRow, "booking_date">) => String(parseYmd(row.booking_date).getDay());

/** The class's start hour ("18" for "18:00 - 19:00"); null when the row has no time. */
export const bookingStartHour = (row: Pick<BookingRow, "class_time">): string | null => {
  const hour = /^\s*(\d{1,2})[:.]/.exec(row.class_time || "")?.[1];
  return hour ? hour.padStart(2, "0") : null;
};

export const startHourLabel = (hour: string) => `${hour}:00`;

/**
 * The Full List's rule for one booking - the page filters with it, and so do the dashboard's
 * Bookings measure and its bars, so a card and the page agree.
 */
export function matchesFullList(row: BookingRow, f: FullListFilters): boolean {
  const query = (f.search ?? "").trim().toLowerCase();
  if (query && !bookingRowMatchesSearch(row, query) && !row.user_phone.toLowerCase().includes(query)) return false;
  if (!bookingMatchesStatus(row.status, f.status ?? "all")) return false;
  if (!matchesCoachFilter(row.coach_name, f.coach ?? "all")) return false;
  if (f.type && f.type !== "all" && row.class_name !== f.type) return false;
  if (f.belt && f.belt !== "all" && beltKey(row.user_belt_rank) !== f.belt) return false;
  if (f.source === "manual" && !row.is_manual) return false;
  if (f.source === "self" && row.is_manual) return false;
  if (f.day && f.day !== "all" && bookingWeekday(row) !== f.day) return false;
  if (f.hour && f.hour !== "all" && bookingStartHour(row) !== f.hour) return false;
  if (f.member && !bookingForMember(row, f.member)) return false;
  return true;
}

export const buildCoachName = (
  primary: string | null | undefined,
  extraIds: string[],
  coachNameMap: Record<string, string>,
  fallback?: string | null,
): string => {
  const names = [primary, ...extraIds.map(id => coachNameMap[id]), !primary ? fallback : null]
    .filter((n): n is string => !!n && n !== "Unassigned");
  return names.length > 0 ? names.join(" · ") : "Unassigned";
};

// Past-data display rules: past dates are read-only. A past row shows what was frozen when it
// was booked, a future row shows the live schedule.

/** Occurrence key shared by bookings, overrides, and schedule occurrences. */
export const occurrenceKey = (date: string, scheduleId: string) => `${date}__${scheduleId}`;

export interface SnapshotSource {
  booking_date?: string | null;
  schedule_id?: string | null;
  coach_name_snapshot?: string | null;
  class_time_snapshot?: string | null;
}

/**
 * First non-empty coach / time snapshot per occurrence. A past By Class card header reads
 * these, so its coach and time stay frozen even when the template changes later.
 */
export function buildSnapshotMaps(rows: SnapshotSource[]): {
  coach: Record<string, string>;
  time: Record<string, string>;
} {
  const coach: Record<string, string> = {};
  const time: Record<string, string> = {};
  for (const row of rows) {
    if (!row.schedule_id || !row.booking_date) continue;
    const key = occurrenceKey(row.booking_date, row.schedule_id);
    if (row.coach_name_snapshot && !coach[key]) coach[key] = row.coach_name_snapshot;
    if (row.class_time_snapshot && !time[key]) time[key] = row.class_time_snapshot;
  }
  return { coach, time };
}

export interface ActiveOverrideTimes {
  start_time?: string | null;
  end_time?: string | null;
}

/**
  * A booking row's class time. Past → the snapshot. Future → a week override that
  * is not cancelled, else the live template, else whatever snapshot exists.
 */
export function bookingRowClassTime(row: {
  isPast: boolean;
  class_time_snapshot?: string | null;
  time_slot?: string | null;
  schedule_start?: string | null;
  schedule_end?: string | null;
  activeOverride?: ActiveOverrideTimes | null;
}): string {
  if (row.isPast) return row.class_time_snapshot ?? row.time_slot ?? "";
  const o = row.activeOverride;
  if (o?.start_time && o?.end_time) return `${o.start_time.slice(0, 5)} - ${o.end_time.slice(0, 5)}`;
  if (row.schedule_start && row.schedule_end) {
    return `${row.schedule_start.slice(0, 5)} - ${row.schedule_end.slice(0, 5)}`;
  }
  return row.class_time_snapshot ?? row.time_slot ?? "";
}

/** A booking row's class name: past → snapshot first, future → live name first. */
export function bookingRowClassName(row: {
  isPast: boolean;
  class_name_snapshot?: string | null;
  live_name?: string | null;
}): string {
  return row.isPast
    ? (row.class_name_snapshot ?? row.live_name ?? "Unknown")
    : (row.live_name ?? row.class_name_snapshot ?? "Unknown");
}

export const formatRangeLabel = (from: string, to: string) => {
  if (!from || !to) return "";
  if (from === to) {
    return parseYmd(from).toLocaleDateString("en-US", {
      weekday: "short",
      day: "2-digit",
      month: "short",
    });
  }
  const f = parseYmd(from).toLocaleDateString("en-US", { day: "2-digit", month: "short" });
  const t = parseYmd(to).toLocaleDateString("en-US", { day: "2-digit", month: "short" });
  return `${f} – ${t}`;
};

export const formatHeaderDate = (value: string) =>
  parseYmd(value).toLocaleDateString("en-US", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

export const formatClassTime = (value?: string | null) => (value || "").trim().toUpperCase() || "—";

export const getPresetRange = (preset: DatePreset, customFrom: string, customTo: string) => {
  const today = todayJakartaYmd();
  const todayDate = parseYmd(today);

  if (preset === "all_time") return { from: "2000-01-01", to: "2099-12-31" };
  if (preset === "today") return { from: today, to: today };
  if (preset === "yesterday") {
    const d = formatYmd(addDays(todayDate, -1));
    return { from: d, to: d };
  }
  if (preset === "tomorrow") {
    const d = formatYmd(addDays(todayDate, 1));
    return { from: d, to: d };
  }

  if (preset === "this_week") {
    const day = todayDate.getDay();
    const offset = day === 0 ? -6 : 1 - day;
    const monday = addDays(todayDate, offset);
    const sunday = addDays(monday, 6);
    return { from: formatYmd(monday), to: formatYmd(sunday) };
  }

  if (preset === "this_month") {
    const start = new Date(todayDate.getFullYear(), todayDate.getMonth(), 1, 12, 0, 0, 0);
    const end = new Date(todayDate.getFullYear(), todayDate.getMonth() + 1, 0, 12, 0, 0, 0);
    return { from: formatYmd(start), to: formatYmd(end) };
  }

  return {
    from: customFrom || today,
    to: customTo || customFrom || today,
  };
};

export const enumerateDates = (from: string, to: string) => {
  const dates: string[] = [];
  const fromDate = parseYmd(from);
  const toDate = parseYmd(to);
  let cursor = new Date(fromDate);
  while (cursor <= toDate) {
    dates.push(formatYmd(cursor));
    cursor = addDays(cursor, 1);
  }
  return dates;
};
