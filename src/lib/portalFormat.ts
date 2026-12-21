/**
 * Date and time wording for the member + coach portal. Every date is a "YYYY-MM-DD" booking date or a timestamp shown in
 * Asia/Jakarta, the way the rest of the app compares them (`todayJakartaYmd`), so nothing here uses
 * the device's own time zone.
 */

import { todayJakartaYmd } from "@/lib/format";

const JAKARTA = "Asia/Jakarta";

/** A "YYYY-MM-DD" as a Date at UTC noon - formatted with `timeZone: "UTC"` it never drifts a day. */
const ymdDate = (ymd: string) => new Date(`${ymd}T12:00:00Z`);

const fmt = (ymd: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(ymdDate(ymd))
    // Newer ICU abbreviates September as "Sept"; the app writes "Sep" like every other month.
    .replace(/\bSept\b/, "Sep");

/** "Tuesday, 23 September 2026" (or without the year). */
export function longDate(ymd: string, withYear = true): string {
  const weekday = fmt(ymd, { weekday: "long" });
  const rest = fmt(ymd, withYear ? { day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "long" });
  return `${weekday}, ${rest}`;
}

/** "Wed 24 Sep" */
export function shortDay(ymd: string): string {
  return `${fmt(ymd, { weekday: "short" })} ${fmt(ymd, { day: "numeric", month: "short" })}`;
}

/** "Wed, 24 Sep 2026" */
export function mediumDate(ymd: string): string {
  return `${fmt(ymd, { weekday: "short" })}, ${fmt(ymd, { day: "numeric", month: "short", year: "numeric" })}`;
}

/** "2 Dec" */
export function dayMonth(ymd: string): string {
  return fmt(ymd, { day: "numeric", month: "short" });
}

/** "17 Oct 2026" */
export function dayMonthYear(ymd: string): string {
  return fmt(ymd, { day: "numeric", month: "short", year: "numeric" });
}

/** "Mar 2024" */
export function monthYear(ymd: string): string {
  return fmt(ymd, { month: "short", year: "numeric" });
}

/** "September 2026" */
export function monthLong(ym: string): string {
  return fmt(`${ym}-01`, { month: "long", year: "numeric" });
}

/** "Sep" */
export function monthShort(ym: string): string {
  return fmt(`${ym}-01`, { month: "short" });
}

/** The day a "YYYY-MM-DD" falls `days` after `ymd`. */
export function addDaysYmd(ymd: string, days: number): string {
  const d = ymdDate(ymd);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (both "YYYY-MM-DD"). */
export function daysBetween(from: string, to: string): number {
  return Math.round((ymdDate(to).getTime() - ymdDate(from).getTime()) / 86_400_000);
}

/** 0 = Sunday … 6 = Saturday, the `class_schedule.day_of_week` convention. */
export function weekdayOf(ymd: string): number {
  return ymdDate(ymd).getUTCDay();
}

/** The Monday of the week a date falls in. */
export function mondayOf(ymd: string): string {
  const dow = weekdayOf(ymd);
  return addDaysYmd(ymd, dow === 0 ? -6 : 1 - dow);
}

/** "Today" · "Tomorrow" · "Wed 24 Sep" */
export function relativeDay(ymd: string, today: string = todayJakartaYmd()): string {
  if (ymd === today) return "Today";
  if (ymd === addDaysYmd(today, 1)) return "Tomorrow";
  return shortDay(ymd);
}

/** "Today · Tue 23 Sep" for today, "Wed 24 Sep" otherwise - the day eyebrow. */
export function dayEyebrow(ymd: string, today: string = todayJakartaYmd()): string {
  return ymd === today ? `Today · ${shortDay(ymd)}` : shortDay(ymd);
}

/** "18:30" from "18:30:00". */
export function hm(time: string | null | undefined): string {
  return (time || "").slice(0, 5);
}

/** Minutes since midnight for "HH:MM[:SS]". */
export function toMinutes(time: string | null | undefined): number {
  const [h, m] = (time || "0:0").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** "HH:MM" from minutes since midnight. */
export function fromMinutes(total: number): string {
  const m = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** The current Jakarta wall-clock time in minutes since midnight. */
export function nowJakartaMinutes(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: JAKARTA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(now);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

/** "HH:MM" of a timestamp in Jakarta. */
export function jakartaTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: JAKARTA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(new Date(iso));
}

/** "YYYY-MM-DD" of a timestamp in Jakarta. */
export function jakartaYmd(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: JAKARTA, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(iso));
}

/** "Good morning" / "Good afternoon" / "Good evening" by the Jakarta clock. */
export function greetingFor(now: Date = new Date()): string {
  const h = Math.floor(nowJakartaMinutes(now) / 60);
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/**
 * A notification's time: "10 minutes ago", "2 hours ago", "Yesterday, 17:05",
 * "18 Sep 2026".
 */
export function notificationTime(iso: string, now: Date = new Date()): string {
  const mins = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000));
  const day = jakartaYmd(iso);
  const today = jakartaYmd(now.toISOString());
  if (day === today) {
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins} ${mins === 1 ? "minute" : "minutes"} ago`;
    const h = Math.floor(mins / 60);
    return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  }
  if (day === addDaysYmd(today, -1)) return `Yesterday, ${jakartaTime(iso)}`;
  return dayMonthYear(day);
}

/** Group name for the Notifications page: Today / Yesterday / Earlier. */
export function notificationGroup(iso: string, now: Date = new Date()): "Today" | "Yesterday" | "Earlier" {
  const day = jakartaYmd(iso);
  const today = jakartaYmd(now.toISOString());
  if (day === today) return "Today";
  if (day === addDaysYmd(today, -1)) return "Yesterday";
  return "Earlier";
}
