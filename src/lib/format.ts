/**
 * Shared formatting utilities used across the application.
 * Import from here instead of defining inline in components.
 */

/** Format a number as Indonesian Rupiah (IDR). */
export const formatIDR = (amount: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
  }).format(amount);

/** Parse a "YYYY-MM-DD" string into a local Date (noon to avoid TZ drift). */
export const parseYmd = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1, 12, 0, 0, 0);
};

/** Format a Date as "YYYY-MM-DD". */
export const formatYmd = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/** Return a new Date shifted by `days` days. */
export const addDays = (date: Date, days: number) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};

/** Format a date string for display (e.g. "Jan 5, 2025"). */
export const formatDate = (d: string) =>
  new Date(d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * A "YYYY-MM-DD" date as "Jan 05, 2026" - exactly Postgres `to_char(d, 'Mon DD, YYYY')`,
 * the format the notification triggers write, so client-sent notifications read the same.
 * Pure string work: no Date object, so no timezone can shift the day.
 */
export const bookingDateLabel = (ymd: string) => {
  const [year, month, day] = ymd.slice(0, 10).split("-").map(Number);
  return `${SHORT_MONTHS[month - 1]} ${String(day).padStart(2, "0")}, ${year}`;
};

/** Today's date as "YYYY-MM-DD" in Asia/Jakarta (WIB).
 *  Use this for booking_date comparisons - `toISOString()` returns UTC,
 *  which rolls over up to 7 hours before midnight in Jakarta. */
export const todayJakartaYmd = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

/** Convert a "YYYY-MM-DD" date to the UTC ISO timestamp for 23:59:59 Asia/Jakarta (WIB, UTC+7)
 *  that same calendar day - i.e. end of day in Jakarta, not UTC midnight (which is 07:00 WIB).
 *  Use this for any admin-picked "expires on this date" field so it lasts the whole day for
 *  Indonesian users. Returns null for an empty/invalid input. */
export const endOfDayJakartaIso = (ymd: string): string | null => {
  if (!ymd) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  return `${ymd}T16:59:59.999Z`;
};

/** Format an ISO timestamp as "YYYY-MM-DD" in Asia/Jakarta - the read-back counterpart
 *  of `endOfDayJakartaIso`, so re-opening the edit form shows the same calendar day
 *  regardless of the admin's own browser timezone. */
export const ymdInJakarta = (value?: string | null): string => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(parsed);
};

/** An ISO timestamp as "20 Oct 2026, 10:05" in Asia/Jakarta (a log row's time). */
export const formatDateTimeJakarta = (value: string): string =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value));
