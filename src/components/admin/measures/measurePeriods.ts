import { presetRange } from "@/lib/reportPeriod";
import type { ReportRangePreset } from "@/types/report";
import { formatReportPeriod } from "@/lib/reportExport";
import { endingWindowRange } from "@/components/admin/reports/members/membersEnding";
import type { Measure, MeasurePeriod } from "@/components/admin/measures/measures";

/**
 * The periods a built card counts over: the Reports presets, named as
 * the Reports period picker names them, and the windows ahead of Expiring Soon. A card always shows
 * the period it was saved with, resolved against today each time it renders.
 */
export const MEASURE_PERIOD_LABELS: Record<MeasurePeriod, string> = {
  day: "Today",
  yesterday: "Yesterday",
  last_7_days: "Last 7 Days",
  week: "This Week",
  last_week: "Last Week",
  month: "This Month",
  last_month: "Last Month",
  year: "This Year",
  all: "All Time",
  custom: "Custom",
  next_7_days: "Next 7 Days",
  next_14_days: "Next 14 Days",
  next_30_days: "Next 30 Days",
};

export const isMeasurePeriod = (value: string | null | undefined): value is MeasurePeriod =>
  !!value && Object.prototype.hasOwnProperty.call(MEASURE_PERIOD_LABELS, value);

/** All Time starts here: the earliest date anything was recorded (the Bookings page uses the same). */
export const ALL_TIME_FROM = "2000-01-01";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

const AHEAD_DAYS: Partial<Record<MeasurePeriod, number>> = { next_7_days: 7, next_14_days: 14, next_30_days: 30 };

/** The last day of the month `ymd` falls in. */
const monthEnd = (ymd: string) => {
  const [y, m] = ymd.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${ymd.slice(0, 8)}${String(last).padStart(2, "0")}`;
};

/** The Sunday ending the ISO week `ymd` falls in. */
const weekEnd = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const toSunday = (7 - date.getUTCDay()) % 7;
  date.setUTCDate(date.getUTCDate() + toSunday);
  return date.toISOString().slice(0, 10);
};

/**
 * The dates a period covers today, for one measure: null when the measure has no period, or a
 * Custom period lacks valid dates. A measure about what is still to come counts This Week and
 * This Month to their last day, as Ask does for packages ending.
 */
export function measurePeriodRange(
  measure: Pick<Measure, "periods" | "ahead">,
  period: string | null,
  today: string,
  custom: { from?: string; to?: string } = {},
): { from: string; to: string } | null {
  if (measure.periods.length === 0 || !isMeasurePeriod(period)) return null;
  const ahead = AHEAD_DAYS[period];
  if (ahead) return endingWindowRange(today, ahead);
  if (period === "custom") {
    const { from, to } = custom;
    return from && to && YMD.test(from) && YMD.test(to) && from <= to ? { from, to } : null;
  }
  if (period === "all") return { from: ALL_TIME_FROM, to: today };
  const range = presetRange(period as ReportRangePreset, today);
  if (!range.from || !range.to) return null;
  if (measure.ahead && period === "week") return { from: range.from, to: weekEnd(today) };
  if (measure.ahead && period === "month") return { from: range.from, to: monthEnd(today) };
  return { from: range.from, to: range.to };
}

/** The period line under a card's number: `Last 7 Days · 14 Oct - 20 Oct 2026`. */
export function measurePeriodLine(period: string | null, range: { from: string; to: string } | null): string {
  if (!isMeasurePeriod(period) || !range) return "";
  const label = MEASURE_PERIOD_LABELS[period];
  if (period === "all") return label;
  return `${period === "custom" ? "" : `${label} · `}${formatReportPeriod(range)}`;
}
