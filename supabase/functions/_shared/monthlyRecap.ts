/**
 * The monthly recap email's text: pure, no imports, so the edge function `send-monthly-recap` and
 * the app read the same code.
 *
 * Only the lines that need nothing but the month's totals are mirrored; the per-class lines
 * (busiest class, quiet class, strongest time slot) need every session, which stays in the app.
 */

/** Totals the email reports, from `monthly_recap_figures()` (the Per Session Report's own counting rules). */
export type RecapFigures = {
  bookings: number;
  attended: number;
  no_show: number;
  not_checked_in: number;
};

export const MIN_CHANGE_PCT = 10;

const ID_INT = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const int = (n: number) => ID_INT.format(Math.round(n));
const pct0 = (n: number) => `${Math.round(n)}%`;

export const attendanceRate = (f: RecapFigures) => (f.bookings > 0 ? (f.attended / f.bookings) * 100 : 0);

function changePct(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/** = `changeSentence()` in reportInsights.ts, for whole numbers. */
export function changeSentence(
  subject: string,
  current: number,
  previous: number | null | undefined,
  opts: { minBase?: number; compareLabel?: string; plural?: boolean } = {},
): string | null {
  if (previous == null) return null;
  const { minBase = 5, compareLabel = "the previous period", plural = true } = opts;
  if (Math.max(current, previous) < minBase) return null;
  const change = changePct(current, previous);
  if (change == null || Math.abs(change) < MIN_CHANGE_PCT) return null;
  const verb = plural ? "are" : "is";
  return `${subject} ${verb} ${change > 0 ? "up" : "down"} ${pct0(Math.abs(change))} on ${compareLabel} (${int(current)} vs ${int(previous)}).`;
}

/** The insight lines: the bookings and check-in rate lines of `classInsights()`, plus the work left to do. */
export function recapInsights(current: RecapFigures, previous: RecapFigures | null, compareLabel: string): string[] {
  if (current.bookings === 0) return ["No class bookings in this month."];
  const k = attendanceRate(current);
  const p = previous ? attendanceRate(previous) : 0;
  const lines = [
    changeSentence("Bookings", current.bookings, previous?.bookings, { minBase: 10, compareLabel }),
    previous && current.bookings >= 10 && previous.bookings >= 10 && Math.abs(k - p) >= 5
      ? `Check-in rate ${k > p ? "rose" : "fell"} to ${pct0(k)} of bookings (was ${pct0(p)}).`
      : null,
    current.not_checked_in > 0
      ? `${int(current.not_checked_in)} ${current.not_checked_in === 1 ? "booking was" : "bookings were"} never checked in or marked absent, so ${current.not_checked_in === 1 ? "it does" : "they do"} not count as attended.`
      : null,
  ];
  return lines.filter((l): l is string => !!l);
}

/** The figure lines: each total, with last month's beside it. */
export function recapFigureLines(current: RecapFigures, previous: RecapFigures | null, previousMonth: string): string[] {
  const was = (n: number | string) => (previous ? ` (${previousMonth}: ${n})` : "");
  return [
    `Bookings: ${int(current.bookings)}${was(int(previous?.bookings ?? 0))}`,
    `Attended: ${int(current.attended)}${was(int(previous?.attended ?? 0))}`,
    `Attendance rate: ${pct0(attendanceRate(current))}${was(pct0(previous ? attendanceRate(previous) : 0))}`,
    `No-shows: ${int(current.no_show)}${was(int(previous?.no_show ?? 0))}`,
    `Not checked in: ${int(current.not_checked_in)}`,
  ];
}

// Dates (Asia/Jakarta, UTC+7, no daylight saving)

const pad = (n: number) => String(n).padStart(2, "0");

/** Today's date in Jakarta as YYYY-MM-DD. */
export function jakartaToday(now: Date): string {
  const t = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** The whole calendar month before the one `ymd` falls in. */
export function monthBefore(ymd: string): { from: string; to: string } {
  const [y, m] = ymd.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 2, 1));
  const last = new Date(Date.UTC(y, m - 1, 0));
  const fmt = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return { from: fmt(first), to: fmt(last) };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "September 2026". */
export function monthLabel(ymd: string): string {
  const [y, m] = ymd.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** The Per Session Report on those dates (= perSessionReportUrl() in classSessionsData.ts). */
export function perSessionReportPath(from: string, to: string): string {
  return `/admin/reports/classes/sessions?reportRange=custom&reportFrom=${from}&reportTo=${to}`;
}

/** Fills `{name}` placeholders; an unknown one is left as written. */
export function fillPlaceholders(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (match, key) => vars[key] ?? match);
}

export const DEFAULT_SUBJECT = "Credence Jiu Jitsu · class recap for {month}";
export const DEFAULT_BODY =
  "Hi {name},\n\nHere is the class recap for {month}.\n\n{figures}\n\n{insights}\n\nThe full report, with every session and who attended: {link}\n\n— Credence Jiu Jitsu";

/** Subject and plain-text body of the recap for one recipient. */
export function buildRecapEmail(input: {
  period: { from: string; to: string };
  current: RecapFigures;
  previous: RecapFigures | null;
  site: string;
  name: string;
  subject?: string | null;
  body?: string | null;
}): { subject: string; text: string } {
  const prev = monthBefore(input.period.from);
  const vars = {
    name: input.name.trim() || "there",
    month: monthLabel(input.period.from),
    figures: recapFigureLines(input.current, input.previous, monthLabel(prev.from)).join("\n"),
    insights: recapInsights(input.current, input.previous, "the month before").map((l) => `- ${l}`).join("\n"),
    link: `${input.site}${perSessionReportPath(input.period.from, input.period.to)}`,
  };
  return {
    subject: fillPlaceholders(input.subject?.trim() || DEFAULT_SUBJECT, vars),
    text: fillPlaceholders(input.body?.trim() || DEFAULT_BODY, vars),
  };
}
