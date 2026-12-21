/**
 * The comparison period every report compares itself with.
 *
 * "This Month" on 2 October is two days long, so comparing it with the two days before it
 * (29–30 September) says nothing. The owner's question is "how are we doing against the same
 * point last month", so each preset compares like with like:
 *
 * | Preset            | Compared with                                    |
 * |-------------------|--------------------------------------------------|
 * | Today             | the same weekday last week                       |
 * | Yesterday         | the day before it                                |
 * | Last 7 Days       | the 7 days before it                             |
 * | This Week         | the same days of last week                       |
 * | Last Week         | the week before it (Monday → Sunday)             |
 * | This Month        | the same days of last month (clamped to its end) |
 * | Last Month        | the whole month before it                        |
 * | This Year         | the same part of last year                       |
 * | Custom            | the window of the same length just before it     |
 * | All Time          | nothing                                          |
 */
import type { ReportDateRange, ReportRangePreset } from "@/types/report";

export type ComparisonPeriod = { from: string; to: string; label: string };

const parse = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return { y, m, d };
};
const ymd = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const toUtc = (s: string) => {
  const { y, m, d } = parse(s);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (t: number) => {
  const date = new Date(t);
  return ymd(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
};
const shiftDays = (s: string, days: number) => fromUtc(toUtc(s) + days * 86_400_000);

/** Inclusive length of a range in days. */
export const rangeDays = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / 86_400_000) + 1;

/** Same calendar position one month earlier, clamped (31 Oct → 30 Sep). */
const monthEarlier = (s: string) => {
  const { y, m, d } = parse(s);
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  return ymd(py, pm, Math.min(d, daysInMonth(py, pm)));
};

/** Same calendar position one year earlier, clamped (29 Feb → 28 Feb). */
const yearEarlier = (s: string) => {
  const { y, m, d } = parse(s);
  return ymd(y - 1, m, Math.min(d, daysInMonth(y - 1, m)));
};

/** ISO weekday of a "YYYY-MM-DD" date: 1 = Monday … 7 = Sunday. */
const isoWeekday = (s: string) => {
  const day = new Date(toUtc(s)).getUTCDay();
  return day === 0 ? 7 : day;
};

/** The whole calendar month before the one `s` falls in (1st → last day). */
const previousMonth = (s: string) => {
  const { y, m } = parse(s);
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  return { from: ymd(py, pm, 1), to: ymd(py, pm, daysInMonth(py, pm)) };
};

/**
 * The dates a preset covers, given today's Jakarta date (`todayJakartaYmd()`).
 *
 * Weeks are ISO calendar weeks (Monday first), matching the schedule's `DAYS_CONFIG` and
 * `streakWeeks()`. "Last Week" and "Last Month" are whole periods - the owner's monthly recap
 * is usually for last month, and "who trained last week" for last Monday → Sunday. "Last 7 Days"
 * is today and the 6 days before, the window of the Dashboard's RECENT SESSIONS card.
 */
export function presetRange(
  preset: ReportRangePreset,
  today: string,
  customFrom = "",
  customTo = "",
): ReportDateRange {
  switch (preset) {
    case "all":
      return { from: null, to: null };
    case "custom":
      return { from: customFrom || null, to: customTo || null };
    case "day":
      return { from: today, to: today };
    case "yesterday": {
      const day = shiftDays(today, -1);
      return { from: day, to: day };
    }
    case "last_7_days":
      return { from: shiftDays(today, -6), to: today };
    case "week":
      return { from: shiftDays(today, -(isoWeekday(today) - 1)), to: today };
    case "last_week": {
      const thisMonday = shiftDays(today, -(isoWeekday(today) - 1));
      return { from: shiftDays(thisMonday, -7), to: shiftDays(thisMonday, -1) };
    }
    case "month":
      return { from: `${today.slice(0, 8)}01`, to: today };
    case "last_month":
      return previousMonth(today);
    case "year":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
}

export function comparisonPeriod(preset: ReportRangePreset, range: ReportDateRange): ComparisonPeriod | null {
  const { from, to } = range;
  if (!from || !to || preset === "all") return null;

  switch (preset) {
    case "day":
      return { from: shiftDays(from, -7), to: shiftDays(to, -7), label: "same day last week" };
    case "yesterday":
      return { from: shiftDays(from, -1), to: shiftDays(to, -1), label: "the day before" };
    case "last_7_days":
      return { from: shiftDays(from, -7), to: shiftDays(to, -7), label: "the 7 days before" };
    case "week":
      return { from: shiftDays(from, -7), to: shiftDays(to, -7), label: "same days last week" };
    case "last_week":
      return { from: shiftDays(from, -7), to: shiftDays(to, -7), label: "the week before" };
    case "month":
      return { from: monthEarlier(from), to: monthEarlier(to), label: "same days last month" };
    case "last_month":
      return { ...previousMonth(from), label: "the month before" };
    case "year":
      return { from: yearEarlier(from), to: yearEarlier(to), label: "same period last year" };
    default: {
      const span = rangeDays(from, to);
      const prevTo = shiftDays(from, -1);
      return {
        from: shiftDays(prevTo, -(span - 1)),
        to: prevTo,
        label: span === 1 ? "the day before" : `the previous ${span} days`,
      };
    }
  }
}

/** True when `date` ("YYYY-MM-DD" or an ISO timestamp's leading date) falls inside the range. */
export const inRange = (date: string | null | undefined, range: { from: string; to: string } | null) => {
  if (!date || !range) return false;
  const d = date.slice(0, 10);
  return d >= range.from && d <= range.to;
};
