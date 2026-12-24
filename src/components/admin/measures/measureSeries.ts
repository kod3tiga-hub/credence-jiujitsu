import { comparisonPeriod, rangeDays, type ComparisonPeriod } from "@/lib/reportPeriod";
import type { ReportRangePreset } from "@/types/report";
import { buildGranularBuckets, type ChartGranularity } from "@/components/admin/reports/members/membersReportAnalytics";
import { measureCountQuery, type CountQuery, type Measure, type MeasureContext, type RecordsMeasure } from "@/components/admin/measures/measures";
import { ALL_TIME_FROM, isMeasurePeriod } from "@/components/admin/measures/measurePeriods";

/**
 * A measure **over time**: the period cut into days, weeks, months or
 * years - the Reports' buckets (`buildGranularBuckets`) - each counted by the measure's own rule, so
 * the buckets add up to the measure's number for the whole period. And the **comparison period** a
 * *Number with change* reads, the Reports' own `comparisonPeriod`.
 */

// `any` here as in measures.ts: a measure's data and record types are its own.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DatedMeasure = RecordsMeasure<any, any>;

/**
 * The measure can be drawn over time and compared: its records carry a date (`dateOf`), or it is a
 * count at a date (`valueAt`).
 */
export const isDatedMeasure = (measure: Measure): measure is DatedMeasure =>
  measure.kind === "records" && (!!measure.dateOf || !!measure.valueAt || !!measure.valueIn);

/** How finely a period is cut: a day each up to a month, a week each up to half a year, then months, then years. */
export function seriesGranularity(range: { from: string; to: string }): ChartGranularity {
  const days = rangeDays(range.from, range.to);
  if (days <= 31) return "daily";
  if (days <= 183) return "weekly";
  if (days <= 3 * 366) return "monthly";
  return "yearly";
}

export interface SeriesBucket {
  key: string;
  /** "Oct 14", "Oct 13 - Oct 19", "Oct 2026", "2026". */
  label: string;
  /** The bucket's own dates, inside the period: a click opens the page on them. */
  from: string;
  to: string;
  value: number | null;
}

/**
 * The period's buckets and each one's number. All Time starts at the first record rather than at
 * `ALL_TIME_FROM`, so the line does not open on decades of zeros. A count at a date (`valueAt`) takes
 * each bucket's value on its last day, as the Reports' growth chart does, so its last point is the number.
 */
export function measureSeries(measure: DatedMeasure, data: unknown, ctx: MeasureContext, start?: string): SeriesBucket[] {
  if (!ctx.period) return [];
  const rows = measure.records(data, ctx);
  const value = measure.value ?? ((list: unknown[]) => list.length);
  const dateOf = measure.dateOf ?? (() => null);
  const range = { from: start ?? seriesStart(measure, data, ctx), to: ctx.period.to };
  const buckets = buildGranularBuckets(range.from, range.to, seriesGranularity(range));
  if (measure.valueIn) {
    return buckets.map((b) => ({ key: b.key, label: b.label, from: b.start, to: b.end, value: measure.valueIn!(data, { from: b.start, to: b.end }) }));
  }
  if (measure.valueAt) {
    return buckets.map((b) => ({ key: b.key, label: b.label, from: b.start, to: b.end, value: measure.valueAt!(data, b.end) }));
  }
  const byBucket = new Map<string, unknown[]>();
  for (const row of rows) {
    const date = dateOf(row);
    if (!date) continue;
    const bucket = buckets.find((b) => date >= b.start && date <= b.end);
    if (!bucket) continue;
    byBucket.set(bucket.key, [...(byBucket.get(bucket.key) ?? []), row]);
  }
  return buckets.map((b) => ({ key: b.key, label: b.label, from: b.start, to: b.end, value: value(byBucket.get(b.key) ?? []) }));
}

/**
 * Where a line starts: the period's first day, or for All Time the first record (the period's last
 * day when there is none). Lines sharing a chart start at the earliest of theirs.
 */
export function seriesStart(measure: DatedMeasure, data: unknown, ctx: MeasureContext): string {
  if (!ctx.period) return "";
  if (ctx.period.from !== ALL_TIME_FROM) return ctx.period.from;
  const dateOf = measure.dateOf ?? (() => null);
  const first = measure.records(data, ctx).map((row) => dateOf(row)).filter((d): d is string => !!d).sort()[0];
  return first && first > ALL_TIME_FROM ? first : ctx.period.to;
}

/**
 * The period a *Number with change* compares with: the Reports' rule for the preset (This Month with
 * the same days of last month…), a Custom or windowed period with the same length just before it.
 * All Time has none.
 */
export function measureComparison(period: string | null, range: { from: string; to: string } | null): ComparisonPeriod | null {
  if (!range || !isMeasurePeriod(period) || period === "all") return null;
  const preset = (period.startsWith("next_") ? "custom" : period) as ReportRangePreset;
  return comparisonPeriod(preset, range);
}

/** The measure's number over the comparison period, as React Query options. */
export function comparisonCountQuery(measure: Measure, ctx: MeasureContext, comparison: { from: string; to: string }): CountQuery {
  return measureCountQuery(measure, { ...ctx, period: { from: comparison.from, to: comparison.to } });
}

export interface GroupBar {
  key: string;
  label: string;
  value: number | null;
  /** The page filter that opens the page on exactly this group's records. */
  filter: MeasureContext["filter"];
}

/**
 * A measure **by group**: its records split by one of the measure's
 * groupings, each counted by the measure's own rule - every record falls in exactly one group, so
 * the bars add up to the number. Largest first, unless the grouping has its own order.
 */
export function measureGroups(measure: Measure, data: unknown, ctx: MeasureContext, groupBy: string): GroupBar[] {
  if (measure.kind !== "records") return [];
  const group = measure.groups?.[groupBy as keyof NonNullable<typeof measure.groups>];
  if (!group) return [];
  const value = measure.value ?? ((list: unknown[]) => list.length);
  const byKey = new Map<string, { label: string; filter: GroupBar["filter"]; rows: unknown[] }>();
  for (const row of measure.records(data, ctx)) {
    const item = group.of(row);
    const entry = byKey.get(item.key) ?? { label: item.label, filter: item.filter, rows: [] };
    entry.rows.push(row);
    byKey.set(item.key, entry);
  }
  const bars = [...byKey].map(([key, e]) => ({ key, label: e.label, value: value(e.rows), filter: e.filter }));
  if (group.order) {
    const rank = (key: string) => {
      const i = group.order!.indexOf(key);
      return i < 0 ? group.order!.length : i;
    };
    return bars.sort((a, b) => rank(a.key) - rank(b.key));
  }
  return bars.sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.label.localeCompare(b.label));
}

/** At most this many groups are stacked or sliced by name; the rest are one grey "Other" (folded, never a 9th hue). */
export const MAX_NAMED_GROUPS = 5;
export const OTHER_GROUP = "__other__";

export interface StackGroup {
  key: string;
  label: string;
  /** The page filter opening exactly this group; null for "Other", which is several groups. */
  filter: MeasureContext["filter"] | null;
  total: number;
}

export interface StackBucket {
  key: string;
  label: string;
  from: string;
  to: string;
  /** Each group's value in this bucket, by `StackGroup.key`. */
  parts: Record<string, number>;
  total: number;
}

/**
 * A measure **over time, split by group**. The period's
 * buckets as `measureSeries` cuts them; in each, the records of every group counted by the measure's
 * own rule. Only for a count or a sum, so the parts of a bucket add up to the bucket, and every bucket
 * to the measure's number. The five largest groups keep their names, largest first; the rest are Other.
 */
export function measureStacks(
  measure: DatedMeasure,
  data: unknown,
  ctx: MeasureContext,
  groupBy: string,
): { buckets: StackBucket[]; groups: StackGroup[] } {
  const group = measure.groups?.[groupBy as keyof NonNullable<typeof measure.groups>];
  if (!ctx.period || !group) return { buckets: [], groups: [] };
  const value = (rows: unknown[]) => measure.value?.(rows) ?? rows.length;
  const dateOf = measure.dateOf ?? (() => null);
  const rows = measure.records(data, ctx);
  const named = measureGroups(measure, data, ctx, groupBy);
  const kept = named.slice(0, MAX_NAMED_GROUPS);
  const keptKeys = new Set(kept.map((g) => g.key));
  const groups: StackGroup[] = kept.map((g) => ({ key: g.key, label: g.label, filter: g.filter, total: g.value ?? 0 }));
  if (named.length > MAX_NAMED_GROUPS) {
    groups.push({ key: OTHER_GROUP, label: "Other", filter: null, total: named.slice(MAX_NAMED_GROUPS).reduce((s, g) => s + (g.value ?? 0), 0) });
  }
  const range = { from: seriesStart(measure, data, ctx), to: ctx.period.to };
  const cut = buildGranularBuckets(range.from, range.to, seriesGranularity(range));
  const buckets = cut.map((b) => {
    const inBucket = rows.filter((row) => {
      const date = dateOf(row);
      return !!date && date >= b.start && date <= b.end;
    });
    const parts: Record<string, number> = {};
    for (const g of groups) {
      const mine = inBucket.filter((row) => {
        const key = group.of(row).key;
        return g.key === OTHER_GROUP ? !keptKeys.has(key) : key === g.key;
      });
      parts[g.key] = value(mine);
    }
    return { key: b.key, label: b.label, from: b.start, to: b.end, parts, total: value(inBucket) };
  });
  return { buckets, groups };
}

export interface HeatCell {
  day: string;
  hour: string;
  value: number;
  /** The page filter for this weekday and start hour (`{ day, hour }`), merged with the card's own. */
  filter: MeasureContext["filter"];
}

/**
 * A measure **by weekday and start hour** - for a count or a
 * sum whose groups include `day` and `hour` (Bookings). Rows are the weekdays Monday first, as the
 * groups order them (Sunday = 0, as `class_schedule.day_of_week`); columns every hour from the earliest
 * to the latest start in the records. The data are the bookings themselves, each on its own date, so a
 * one-time session counts only on the day it ran. A booking with no start time is left out of the grid.
 */
export function measureHeatmap(
  measure: Measure,
  data: unknown,
  ctx: MeasureContext,
): { days: { key: string; label: string }[]; hours: string[]; cells: HeatCell[]; max: number } {
  const empty = { days: [], hours: [], cells: [], max: 0 };
  if (measure.kind !== "records" || !measure.groups?.day || !measure.groups?.hour) return empty;
  const { day: dayGroup, hour: hourGroup } = measure.groups;
  const value = (rows: unknown[]) => measure.value?.(rows) ?? rows.length;
  const byCell = new Map<string, unknown[]>();
  const hoursSeen = new Set<number>();
  const dayLabels = new Map<string, string>();
  for (const row of measure.records(data, ctx)) {
    const day = dayGroup.of(row);
    const hour = hourGroup.of(row);
    if (!hour.filter.hour) continue;
    dayLabels.set(day.key, day.label);
    hoursSeen.add(Number(hour.key));
    const key = `${day.key}|${hour.key}`;
    byCell.set(key, [...(byCell.get(key) ?? []), row]);
  }
  if (hoursSeen.size === 0) return empty;
  const first = Math.min(...hoursSeen);
  const last = Math.max(...hoursSeen);
  const hours = Array.from({ length: last - first + 1 }, (_, i) => String(first + i).padStart(2, "0"));
  const order = dayGroup.order ?? [...dayLabels.keys()];
  const days = order.map((key) => ({ key, label: dayLabels.get(key) ?? WEEKDAY_SHORT[key] ?? key }));
  const cells = days.flatMap((d) =>
    hours.map((h) => ({ day: d.key, hour: h, value: value(byCell.get(`${d.key}|${h}`) ?? []), filter: { day: d.key, hour: h } })),
  );
  return { days, hours, cells, max: Math.max(0, ...cells.map((c) => c.value)) };
}

/** A weekday's name when no record falls on it (the grid still shows every day). */
const WEEKDAY_SHORT: Record<string, string> = { "0": "Sunday", "1": "Monday", "2": "Tuesday", "3": "Wednesday", "4": "Thursday", "5": "Friday", "6": "Saturday" };
