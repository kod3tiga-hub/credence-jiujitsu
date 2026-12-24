/**
 * The member portal's training record, derived from real bookings, belt promotions and the
 * membership row - no stored stats. Pure functions, so Home, Progress, Training History and
 * Achievements all read one set of rules.
 *
 * "Attended" means checked in (`status = attended`, or the legacy `checked_in`): only checked-in
 * classes count as attended, as in the Reports tab.
 */

import { classPhotoFor, type ClassPhoto } from "@/components/portal/portalTheme";
import { ADULT_BELT_COLORS, KIDS_BELT_COLORS, beltName, isKidsOnlyBelt, normalizeBelt, type BeltColor } from "@/lib/beltUtils";
import { bookingCancelTrace } from "@/lib/bookingStatus";
import {
  addDaysYmd, dayMonthYear, hm, mondayOf, monthShort, monthYear, toMinutes,
} from "@/lib/portalFormat";

// Bookings

export interface PortalBooking {
  id: string;
  /** The member it is for (a guardian's list mixes self and children). */
  memberId: string | null;
  /** Entered by the academy rather than the member ("Booked by studio"). */
  isManual: boolean;
  date: string;
  status: string;
  checkedInAt: string | null;
  scheduleId: string | null;
  classId: string | null;
  /** What the session is called (a special class's title wins). */
  name: string;
  category: string | null;
  trainingFormat: string | null;
  level: string | null;
  description: string | null;
  /** Effective "HH:MM" start/end for that date (override → template → snapshot). */
  start: string;
  end: string;
  /** Set when that date's override moved the session: the template start it moved from. */
  movedFrom: string | null;
  coach: string;
  special: { label: string; title: string; posterUrl: string | null; description: string | null } | null;
  /** A cancelling override exists for that date (the session does not run). */
  sessionCancelled: boolean;
  /** The class kind (Gi / No-Gi / Kids / Open Mat) - filters and labels. */
  photo: ClassPhoto;
  /** The real photo: the special class's poster, else the class photo from the Class Manager. */
  image: string | null;
  /** Where on the academy floor ("Mat 1") - that date's override, else the weekly slot. */
  room: string | null;
  /**
   * Who cancelled it and why, while it is cancelled: `cancel_kind` (`member_request` |
   * `academy`, NULL for a member's own or an older cancel), the reason's text, the extra note and
   * `cancelled_by` - from `bookingCancelTrace`; shown through `cancelledByLine` (`src/lib/cancelReasons.ts`).
   */
  cancel?: { kind: string | null; reason: string | null; note: string | null; by: string | null } | null;
}

export const isAttendedStatus = (status: string) => status === "attended" || status === "checked_in";

/** Status wording shown to the member. */
export function bookingStatusLabel(status: string): "Attended" | "Cancelled" | "No Show" | "Confirmed" {
  if (isAttendedStatus(status)) return "Attended";
  if (status === "cancelled") return "Cancelled";
  if (status === "no_show") return "No Show";
  return "Confirmed";
}

/** The four class kinds the history filters by. */
export const CLASS_KIND_LABEL: Record<ClassPhoto, string> = { gi: "Gi", nogi: "No-Gi", openmat: "Open Mat", kids: "Kids" };

/** A raw bookings row (with its joins) to a PortalBooking. Past rows prefer the frozen snapshots. */
export function toPortalBooking(
  row: any,
  today: string,
  opts: {
    override?: any | null;
    special?: { label: string; title: string; posterUrl: string | null; description: string | null } | null;
    coachMap?: Map<string, string>;
  } = {},
): PortalBooking {
  const past = row.booking_date < today;
  const tpl = row.schedule || null;
  const ov = opts.override && opts.override.override_type === "modified" ? opts.override : null;
  const snapTime: string = row.class_time_snapshot || "";
  const [snapStart, snapEnd] = snapTime.split(/\s*-\s*/);

  const liveStart = hm(ov?.start_time || tpl?.start_time || "");
  const liveEnd = hm(ov?.end_time || tpl?.end_time || "");
  const start = past ? hm(snapStart) || liveStart : liveStart || hm(snapStart);
  const end = past ? hm(snapEnd) || liveEnd : liveEnd || hm(snapEnd);
  const movedFrom = !past && ov?.start_time && tpl?.start_time && hm(ov.start_time) !== hm(tpl.start_time) ? hm(tpl.start_time) : null;

  const liveCoach = (() => {
    const primary = ov?.coaches?.full_name || tpl?.coach?.full_name || "";
    const extraIds: string[] = (ov?.extra_coach_ids ?? tpl?.extra_coach_ids) || [];
    const extras = extraIds.map((id) => opts.coachMap?.get(id)).filter(Boolean) as string[];
    return [primary, ...extras].filter(Boolean).join(" · ");
  })();
  const coach = past ? row.coach_name_snapshot || liveCoach : liveCoach || row.coach_name_snapshot || "";

  const special = opts.special ?? null;
  const baseName = past
    ? row.class_name_snapshot || row.classes?.name || "Class"
    : row.classes?.name || row.class_name_snapshot || "Class";
  const name = special?.title || baseName;
  const trainingFormat = ov?.training_format ?? tpl?.training_format ?? null;

  return {
    id: row.id,
    memberId: row.member_id ?? null,
    isManual: !!row.is_manual,
    date: row.booking_date,
    status: row.status,
    checkedInAt: row.checked_in_at ?? null,
    scheduleId: row.schedule_id ?? null,
    classId: row.class_id ?? null,
    name,
    category: row.classes?.category ?? null,
    trainingFormat,
    level: row.classes?.skill_level ?? null,
    description: special?.description || row.classes?.description || null,
    start,
    end,
    movedFrom,
    coach,
    special,
    sessionCancelled: !past && !!opts.override && (opts.override.override_type === "cancelled" || opts.override.is_cancelled),
    photo: classPhotoFor({ category: row.classes?.category, trainingFormat, name }),
    image: special?.posterUrl || row.classes?.image_url || null,
    room: (ov?.room || tpl?.room || "").trim() || null,
    cancel: bookingCancelTrace(row),
  };
}

const byDateTime = (a: PortalBooking, b: PortalBooking) =>
  a.date.localeCompare(b.date) || toMinutes(a.start) - toMinutes(b.start);

/**
 * Bookings still ahead: confirmed from today on, plus today's checked-in class until it
 * ends (so Home can say "Checked in at 18:03"). A session cancelled for that date is left out.
 */
export function upcomingBookings(bookings: PortalBooking[], today: string, nowMinutes: number): PortalBooking[] {
  return bookings
    .filter((b) => {
      if (b.sessionCancelled || b.date < today) return false;
      const endedToday = b.date === today && b.end && toMinutes(b.end) <= nowMinutes;
      if (b.status === "confirmed") return !endedToday;
      return b.date === today && isAttendedStatus(b.status) && !endedToday;
    })
    .sort(byDateTime);
}

/** Past record, newest first: everything but a booking still to come. */
export function historyBookings(bookings: PortalBooking[], today: string): PortalBooking[] {
  return bookings
    .filter((b) => b.status !== "confirmed" || b.date < today)
    .sort((a, b) => byDateTime(b, a));
}

// Stats

export interface TrainingStats {
  total: number;
  monthCount: number;
  /** Non-cancelled bookings this month (attended, still to come, or missed). */
  monthPlanned: number;
  streakWeeks: number;
  /** Six most recent months, oldest first. */
  months: { ym: string; label: string; count: number }[];
  /** The weeks of the current month (Monday-start), oldest first. */
  weeks: { label: string; count: number; current: boolean }[];
  mix: { name: string; count: number }[];
  outcome: { attended: number; cancelled: number; noShow: number; booked: number };
  attendedDates: string[];
}

function weekRuns(attendedDates: string[]): string[] {
  return Array.from(new Set(attendedDates.map(mondayOf))).sort();
}

/** Consecutive training weeks up to now. A week not trained *yet* does not break it. */
export function streakWeeks(attendedDates: string[], today: string): number {
  const weeks = new Set(weekRuns(attendedDates));
  let week = mondayOf(today);
  if (!weeks.has(week)) week = addDaysYmd(week, -7);
  let n = 0;
  while (weeks.has(week)) {
    n += 1;
    week = addDaysYmd(week, -7);
  }
  return n;
}

export function deriveStats(bookings: PortalBooking[], today: string): TrainingStats {
  const attended = bookings.filter((b) => isAttendedStatus(b.status)).sort(byDateTime);
  const attendedDates = attended.map((b) => b.date);
  const month = today.slice(0, 7);

  const months: TrainingStats["months"] = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(`${month}-01T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - i);
    const ym = d.toISOString().slice(0, 7);
    months.push({ ym, label: monthShort(ym), count: attendedDates.filter((x) => x.startsWith(ym)).length });
  }

  const weeks: TrainingStats["weeks"] = [];
  const thisMonday = mondayOf(today);
  for (let w = mondayOf(`${month}-01`), i = 1; w <= thisMonday; w = addDaysYmd(w, 7), i += 1) {
    const to = addDaysYmd(w, 6);
    weeks.push({
      label: `Week ${i}`,
      count: attendedDates.filter((x) => x >= w && x <= to && x.startsWith(month)).length,
      current: w === thisMonday,
    });
  }

  const mixMap = new Map<string, number>();
  attended.forEach((b) => mixMap.set(b.name, (mixMap.get(b.name) || 0) + 1));

  const past = bookings.filter((b) => b.status !== "confirmed");
  const cancelled = past.filter((b) => b.status === "cancelled").length;
  const noShow = past.filter((b) => b.status === "no_show").length;

  return {
    total: attended.length,
    monthCount: attendedDates.filter((x) => x.startsWith(month)).length,
    monthPlanned: bookings.filter((b) => b.date.startsWith(month) && b.status !== "cancelled").length,
    streakWeeks: streakWeeks(attendedDates, today),
    months,
    weeks,
    mix: Array.from(mixMap, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    outcome: { attended: attended.length, cancelled, noShow, booked: attended.length + cancelled + noShow },
    attendedDates,
  };
}

// Belt

export interface BeltPromotion {
  to_belt: string;
  to_stripes: number;
  from_belt: string | null;
  from_stripes: number;
  promotion_date: string;
}

export type Division = "kids" | "adult";

/**
 * The belts of a member's journey. A 16-year-old keeps their kids belt until the next promotion,
 *so a kids belt in hand keeps the 13-belt kids journey in view.
 */
export function divisionBelts(division: Division, heldBelt?: string | null): BeltColor[] {
  if (division === "adult" && heldBelt && isKidsOnlyBelt(normalizeBelt(heldBelt))) return KIDS_BELT_COLORS;
  return division === "kids" ? KIDS_BELT_COLORS : ADULT_BELT_COLORS;
}

/** When the current stripe count was awarded, if a promotion records it. */
export function lastStripeDate(promotions: BeltPromotion[], belt: string | null, stripes: number): string | null {
  if (!belt || stripes <= 0) return null;
  const c = normalizeBelt(belt);
  const hit = promotions
    .filter((p) => normalizeBelt(p.to_belt) === c && p.to_stripes === stripes)
    .sort((a, b) => b.promotion_date.localeCompare(a.promotion_date))[0];
  return hit?.promotion_date ?? null;
}

// Achievements

export interface Achievement {
  name: string;
  earned: boolean;
  /** "Reached on 12 Mar 2024" / "2 more classes to go" … */
  sub: string;
  /** The mobile preview's short line: "Mar 2024" / "2 classes to go" … */
  short: string;
  /** The date earned (for ordering). */
  date: string | null;
  /** Class-count goals show a progress bar while locked. */
  target: number | null;
}

const COUNT_GOALS = [10, 25, 50, 100, 200];
const WEEK_GOALS = [4, 12];

/** The date a run of `n` consecutive training weeks was first completed. */
function weeksRunReached(attendedDates: string[], n: number): string | null {
  const weeks = weekRuns(attendedDates);
  let run = 0;
  let prev: string | null = null;
  for (const w of weeks) {
    run = prev && addDaysYmd(prev, 7) === w ? run + 1 : 1;
    prev = w;
    if (run === n) return attendedDates.filter((d) => mondayOf(d) === w).sort()[0] ?? w;
  }
  return null;
}

/**
 * Milestones from real records only: attended-class counts, weekly streaks, stripes and
 * belts from `belt_promotions`, and the next belt (always "awarded by the coaches").
 */
export function deriveAchievements(input: {
  attendedDates: string[];
  total: number;
  promotions: BeltPromotion[];
  belt: string | null;
  division: Division;
}): Achievement[] {
  const dates = [...input.attendedDates].sort();
  const out: Achievement[] = [];

  if (dates.length) out.push({ name: "First Class", earned: true, sub: `Reached on ${dayMonthYear(dates[0])}`, short: monthYear(dates[0]), date: dates[0], target: 1 });
  else out.push({ name: "First Class", earned: false, sub: "Book and check in to your first class", short: "Your first class", date: null, target: 1 });

  const nextGoal = COUNT_GOALS.find((g) => dates.length < g);
  for (const goal of COUNT_GOALS) {
    if (dates.length >= goal) {
      const d = dates[goal - 1];
      out.push({ name: `${goal} Classes`, earned: true, sub: `Reached on ${dayMonthYear(d)}`, short: monthYear(d), date: d, target: goal });
    } else if (goal === nextGoal || goal <= (nextGoal ?? 0) * 2) {
      const left = goal - dates.length;
      out.push({ name: `${goal} Classes`, earned: false, sub: `${left} more ${left === 1 ? "class" : "classes"} to go`, short: `${left} to go`, date: null, target: goal });
    }
  }

  const promos = [...input.promotions].sort((a, b) => a.promotion_date.localeCompare(b.promotion_date));
  const firstStripe = promos.find((p) => p.to_stripes > 0);
  out.push(firstStripe
    ? { name: "First Stripe", earned: true, sub: `Awarded on ${dayMonthYear(firstStripe.promotion_date)}`, short: monthYear(firstStripe.promotion_date), date: firstStripe.promotion_date, target: null }
    : { name: "First Stripe", earned: false, sub: "Awarded by the coaches", short: "Set by coaches", date: null, target: null });

  const belts = divisionBelts(input.division, input.belt);
  const current = input.belt ? belts.indexOf(normalizeBelt(input.belt)) : -1;
  belts.forEach((c, i) => {
    if (i === 0) return;
    const label = `${beltName(c)} Belt`;
    if (i <= current) {
      const p = promos.find((x) => normalizeBelt(x.to_belt) === c && (!x.from_belt || normalizeBelt(x.from_belt) !== c));
      out.push({ name: label, earned: true, sub: p ? `Awarded on ${dayMonthYear(p.promotion_date)}` : "Awarded by the coaches", short: p ? monthYear(p.promotion_date) : "Awarded", date: p?.promotion_date ?? null, target: null });
    } else if (i === current + 1) {
      out.push({ name: label, earned: false, sub: "Awarded by the coaches", short: "Set by coaches", date: null, target: null });
    }
  });

  for (const n of WEEK_GOALS) {
    const d = weeksRunReached(dates, n);
    out.push(d
      ? { name: `${n} Weeks in a Row`, earned: true, sub: `Trained every week, reached on ${dayMonthYear(d)}`, short: monthYear(d), date: d, target: null }
      : { name: `${n} Weeks in a Row`, earned: false, sub: "Train at least once every week", short: "Weekly training", date: null, target: null });
  }

  const earned = out.filter((a) => a.earned).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const locked = out.filter((a) => !a.earned);
  return [...earned, ...locked];
}

// Profile lines

/**
 * "Classes in a row": attended classes counting back from the latest one until a missed
 * class (No Show). Cancellations are skipped - cancelling in time is not missing a class.
 */
export function attendedInARow(bookings: PortalBooking[], today: string): number {
  const past = bookings
    .filter((b) => b.status !== "cancelled" && (isAttendedStatus(b.status) || b.status === "no_show" || b.date < today))
    .filter((b) => b.status !== "confirmed")
    .sort((a, b) => byDateTime(b, a));
  let n = 0;
  for (const b of past) {
    if (!isAttendedStatus(b.status)) break;
    n += 1;
  }
  return n;
}

/** "Mostly evenings" - when most attended classes started (before 12, before 17, later). */
export function trainingTimeOfDay(bookings: PortalBooking[]): string | null {
  const attended = bookings.filter((b) => isAttendedStatus(b.status) && b.start);
  if (attended.length < 3) return null;
  const counts = { mornings: 0, afternoons: 0, evenings: 0 };
  attended.forEach((b) => {
    const m = toMinutes(b.start);
    if (m < 12 * 60) counts.mornings += 1;
    else if (m < 17 * 60) counts.afternoons += 1;
    else counts.evenings += 1;
  });
  const [best, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return n * 2 > attended.length ? `Mostly ${best}` : null;
}

/** The profile's identity line: "Fundamentals · Mostly evenings · Training since Mar 2025". */
export function profileIdentity(input: {
  audience: "adults" | "kids";
  topClass: string | null;
  timeOfDay: string | null;
  since: string | null;
}): string {
  const parts = [input.topClass || (input.audience === "kids" ? "Kids program" : "Adults program")];
  if (input.timeOfDay) parts.push(input.timeOfDay);
  if (input.since) parts.push(`Training since ${monthYear(`${input.since.slice(0, 7)}-01`)}`);
  return parts.join(" · ");
}

/**
 * A friend's attended classes (from `get_friend_training`) as bookings, so deriveStats can
 * give their months, mix and total with the same rules as the member's own Progress.
 */
export function friendBookings(rows: { booking_date: string; class_name: string }[]): PortalBooking[] {
  return rows.map((r, i) => ({
    id: `f${i}`, memberId: null, isManual: false, date: r.booking_date, status: "attended", checkedInAt: null,
    scheduleId: null, classId: null, name: r.class_name, category: null, trainingFormat: null, level: null,
    description: null, start: "00:00", end: "00:00", movedFrom: null, coach: "", special: null,
    sessionCancelled: false, photo: "gi", image: null, room: null,
  }));
}
