import type { StatusTone } from "@/lib/statusTone";
import { jakartaTime, toMinutes } from "@/lib/portalFormat";

/**
 * The coach portal's teaching rules - pure, so Check-In, Schedule and History read one set of
 * rules. The windows mirror the `coach_check_in` / `coach_check_out` RPCs, which stay the
 * authority: check-in opens 30 minutes before the start and closes at the end; up to 10 minutes
 * after the start is On Time; check-out stays open 60 minutes after the end. "Missed" is never
 * stored - it is an assigned session that ended with no check-in.
 */

export const CHECK_IN_OPENS_MIN = 30;
export const ON_TIME_GRACE_MIN = 10;
export const CHECK_OUT_CLOSES_MIN = 60;

export interface CoachAttendance {
  id: string;
  schedule_id: string | null;
  class_name_snapshot: string | null;
  session_date: string;
  checked_in_at: string;
  check_in_status: "on_time" | "late";
  checked_out_at: string | null;
  scheduled_start_at: string;
  scheduled_end_at: string;
}

/** A session the coach is assigned to on a date (from the live timetable). */
export interface TeachingSession {
  scheduleId: string;
  date: string;
  name: string;
  start: string;
  end: string;
  cancelled: boolean;
}

export type TeachingKind = "cancelled" | "done" | "in" | "coClosed" | "before" | "open" | "missed";
export type TeachingLabel = "Cancelled" | "Checked out" | "On Time" | "Late" | "Upcoming" | "Check-in open" | "Missed";

/**
 * A teaching session's tone - colour = who acts next (`src/lib/statusTone.ts`): check-in open
 * waits on the coach, a late check-in is for the academy to follow up, a missed or cancelled
 * session has stopped. "You teach" is a marker, not a status (`Tag tone="accent"`).
 */
export const TEACHING_TONE: Record<TeachingLabel | "Booked", StatusTone> = {
  Cancelled: "error",
  Upcoming: "neutral",
  "Check-in open": "info",
  "On Time": "success",
  Late: "warning",
  "Checked out": "success",
  Missed: "error",
  Booked: "neutral",
};

export const hhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Minutes between two timestamps, never negative. */
const diffMin = (fromIso: string, toIso: string) => Math.max(0, Math.round((new Date(toIso).getTime() - new Date(fromIso).getTime()) / 60000));

/** Minutes taught: from check-in (or the start, if earlier) to check-out; null until checked out. */
export function minutesTaught(a: Pick<CoachAttendance, "checked_in_at" | "checked_out_at" | "scheduled_start_at">): number | null {
  if (!a.checked_out_at) return null;
  const from = new Date(a.checked_in_at) > new Date(a.scheduled_start_at) ? a.checked_in_at : a.scheduled_start_at;
  return diffMin(from, a.checked_out_at);
}

/**
 * A session's state at `nowMin` (Jakarta minutes) on `today`. A future date is Upcoming, a
 * past date without a check-in is Missed.
 */
export function teachingState(s: TeachingSession, att: CoachAttendance | undefined, today: string, nowMin: number): { kind: TeachingKind; label: TeachingLabel } {
  const st = toMinutes(s.start), en = toMinutes(s.end);
  if (s.cancelled) return { kind: "cancelled", label: "Cancelled" };
  if (att?.checked_out_at) return { kind: "done", label: "Checked out" };
  if (att) {
    const open = s.date > today || (s.date === today && nowMin <= en + CHECK_OUT_CLOSES_MIN);
    return { kind: open ? "in" : "coClosed", label: att.check_in_status === "late" ? "Late" : "On Time" };
  }
  if (s.date > today) return { kind: "before", label: "Upcoming" };
  if (s.date < today) return { kind: "missed", label: "Missed" };
  if (nowMin < st - CHECK_IN_OPENS_MIN) return { kind: "before", label: "Upcoming" };
  if (nowMin < en) return { kind: "open", label: "Check-in open" };
  return { kind: "missed", label: "Missed" };
}

/** Which of today's sessions the Check-In page leads with: open, then teaching, then next. */
export function focusOf<T extends { kind: TeachingKind; start: string }>(cards: T[]): T | null {
  const rank = (k: TeachingKind) => (k === "open" ? 0 : k === "in" ? 1 : k === "before" ? 2 : 9);
  return cards.filter((c) => rank(c.kind) < 9).sort((a, b) => rank(a.kind) - rank(b.kind) || toMinutes(a.start) - toMinutes(b.start))[0] ?? null;
}

const fmtDuration = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

/** The line under a session on the focus card. */
export function focusLine(s: TeachingSession, kind: TeachingKind, att: CoachAttendance | undefined, nowMin: number): { text: string; late: boolean } {
  const st = toMinutes(s.start), en = toMinutes(s.end);
  if (kind === "in" && nowMin > en) return { text: `Ended ${nowMin - en} min ago. Check-out closes at ${hhmm(en + CHECK_OUT_CLOSES_MIN)} WIB.`, late: false };
  if (kind === "in" && att) return { text: `Checked in ${jakartaTime(att.checked_in_at)}. Check out when the session ends.`, late: false };
  if (kind === "open") {
    if (nowMin < st) return { text: `Starts in ${fmtDuration(st - nowMin)}. Up to ${hhmm(st + ON_TIME_GRACE_MIN)} counts as On Time.`, late: false };
    if (nowMin <= st + ON_TIME_GRACE_MIN) return { text: `Started ${nowMin - st} min ago. Still On Time until ${hhmm(st + ON_TIME_GRACE_MIN)}.`, late: false };
    return { text: `Started ${nowMin - st} min ago. Checking in now counts as Late.`, late: true };
  }
  return { text: `Starts in ${fmtDuration(Math.max(0, st - nowMin))}.`, late: false };
}

/** The row line on the desktop list. */
export function rowLine(s: TeachingSession, kind: TeachingKind, att: CoachAttendance | undefined, extra = ""): string {
  const st = toMinutes(s.start);
  if (kind === "cancelled") return "Session cancelled. No check-in needed.";
  if (kind === "before") return `Check-in opens ${hhmm(st - CHECK_IN_OPENS_MIN)} WIB${extra ? ` · ${extra}` : ""}`;
  if (kind === "missed") return "Ended with no check-in";
  if (kind === "coClosed") return "Check-out closed. The academy records the end time.";
  if (kind === "open") return `Check-in open · On Time until ${hhmm(st + ON_TIME_GRACE_MIN)}`;
  const taught = att ? minutesTaught(att) : null;
  return [att ? `Checked in ${jakartaTime(att.checked_in_at)}` : "", att?.checked_out_at ? `Out ${jakartaTime(att.checked_out_at)} · ${taught ?? 0} min taught` : ""]
    .filter(Boolean).join(" · ");
}

// History

export interface HistoryRow {
  key: string;
  date: string;
  name: string;
  start: string;
  end: string;
  status: "On Time" | "Late" | "Missed";
  inTime: string | null;
  minutes: number | null;
}

/**
 * The coach's teaching record: every assigned session that has ended, with its check-in if
 * there is one (Missed if not), plus every check-in the live timetable no longer produces
 * (a deleted or moved slot) - a check-in only succeeds for an assigned session. Newest first.
 */
export function historyRows(assigned: TeachingSession[], attendance: CoachAttendance[], today: string, nowMin: number): HistoryRow[] {
  const byKey = new Map(attendance.filter((a) => a.schedule_id).map((a) => [`${a.schedule_id}|${a.session_date}`, a]));
  const used = new Set<string>();
  const rows: HistoryRow[] = [];
  for (const s of assigned) {
    if (s.cancelled) continue;
    const ended = s.date < today || (s.date === today && nowMin >= toMinutes(s.end));
    const key = `${s.scheduleId}|${s.date}`;
    const a = byKey.get(key);
    if (!a && !ended) continue;
    if (a) used.add(a.id);
    rows.push({
      key, date: s.date, name: s.name, start: s.start, end: s.end,
      status: a ? (a.check_in_status === "late" ? "Late" : "On Time") : "Missed",
      inTime: a ? jakartaTime(a.checked_in_at) : null,
      minutes: a ? minutesTaught(a) : null,
    });
  }
  for (const a of attendance) {
    if (used.has(a.id)) continue;
    rows.push({
      key: a.id, date: a.session_date, name: a.class_name_snapshot || "Class",
      start: jakartaTime(a.scheduled_start_at), end: jakartaTime(a.scheduled_end_at),
      status: a.check_in_status === "late" ? "Late" : "On Time",
      inTime: jakartaTime(a.checked_in_at), minutes: minutesTaught(a),
    });
  }
  return rows.sort((x, y) => (x.date === y.date ? toMinutes(y.start) - toMinutes(x.start) : x.date < y.date ? 1 : -1));
}

export function historyStats(rows: HistoryRow[]): { taught: number; missed: number; onTimePct: number; minutes: number } {
  const taught = rows.filter((r) => r.status !== "Missed");
  const onTime = taught.filter((r) => r.status === "On Time").length;
  return {
    taught: taught.length,
    missed: rows.length - taught.length,
    onTimePct: taught.length ? Math.round((onTime / taught.length) * 100) : 0,
    minutes: taught.reduce((sum, r) => sum + (r.minutes ?? 0), 0),
  };
}

/** Check-ins in the current calendar year (the profile's "Classes taught in 2026"). */
export const taughtThisYear = (attendance: CoachAttendance[], today: string) =>
  attendance.filter((a) => a.session_date.slice(0, 4) === today.slice(0, 4)).length;
