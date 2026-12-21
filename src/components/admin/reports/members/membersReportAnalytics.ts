import type { StatusTone } from "@/lib/statusTone";
import { parseYmd, formatYmd, addDays } from "@/lib/format";

export type MembersRangePreset = "all" | "day" | "week" | "month" | "year" | "custom";

export type Bucket = {
  key: string;
  label: string;
  start: string;
  end: string;
};

export const toDateOnly = (value?: string | null) => (value || "").split("T")[0] || null;

const toTitleCase = (value: string) =>
  value
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");

export const formatDate = (value: string | null) => {
  if (!value) return "-";
  const date = parseYmd(value);
  return date.toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" });
};

export const daysDiff = (from: string, to: string) => {
  const fromDate = parseYmd(from);
  const toDate = parseYmd(to);
  return Math.floor((toDate.getTime() - fromDate.getTime()) / 86400000);
};

/** A report row's membership status as a tone (`src/lib/statusTone.ts`). */
export const memberStatusTone = (status: string | null, isOverdueActive: boolean): StatusTone => {
  if (isOverdueActive || status === "expired") return "error";
  if (status === "active" || status === "trial") return "success";
  return "neutral"; // inactive, none
};

export const formatStatusLabel = (status: string | null, isOverdueActive: boolean) => {
  if (isOverdueActive) return "Expired";
  // No membership record at all - use the standard vocabulary from
  // src/lib/membershipStatus.ts (membershipStatusMeta()), not "Unknown".
  if (!status) return "No Membership";
  return toTitleCase(status.replace(/_/g, " "));
};

const startOfWeekMonday = (date: Date) => {
  const d = new Date(date);
  const day = d.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + offset);
  d.setHours(12, 0, 0, 0);
  return d;
};

const endOfWeekSunday = (date: Date) => {
  const start = startOfWeekMonday(date);
  return addDays(start, 6);
};

export const isDateInRange = (dateValue: string | null, from: string | null, to: string | null) => {
  if (!dateValue) return false;
  if (from && dateValue < from) return false;
  if (to && dateValue > to) return false;
  return true;
};

const monthLabel = (date: Date) =>
  date.toLocaleDateString("en-US", { month: "short", year: "2-digit" });

const dayLabel = (date: Date) =>
  date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

export const buildBuckets = (from: string | null, to: string | null, requestedSegments = 4) => {
  if (!from || !to) return [] as Bucket[];

  const start = parseYmd(from);
  const end = parseYmd(to);
  const spanDays = Math.max(1, Math.floor((end.getTime() - start.getTime()) / 86400000) + 1);

  // Keep visuals tidy by bounding period count and preventing empty buckets.
  const safeRequestedSegments = Math.max(2, Math.min(8, Math.floor(requestedSegments || 4)));
  const segmentCount = Math.max(1, Math.min(safeRequestedSegments, spanDays));

  const buckets: Bucket[] = [];
  for (let index = 0; index < segmentCount; index += 1) {
    const startOffset = Math.floor((index * spanDays) / segmentCount);
    const endOffset = Math.floor(((index + 1) * spanDays) / segmentCount) - 1;

    const bucketStartDate = addDays(start, startOffset);
    const bucketEndDate = endOffset >= startOffset ? addDays(start, endOffset) : addDays(bucketStartDate, -1);
    const clampedEndDate = bucketEndDate > end ? end : bucketEndDate;

    const bucketStart = formatYmd(bucketStartDate);
    const bucketEnd = formatYmd(clampedEndDate);
    const label = bucketStartDate <= clampedEndDate
      ? (bucketStart === bucketEnd
        ? dayLabel(bucketStartDate)
        : `${dayLabel(bucketStartDate)} - ${dayLabel(clampedEndDate)}`)
      : dayLabel(bucketStartDate);

    buckets.push({
      key: `${bucketStart}-${index}`,
      label,
      start: bucketStart,
      end: bucketEnd,
    });
  }

  return buckets;
};

export type ChartGranularity = "daily" | "weekly" | "monthly" | "yearly";

export const buildGranularBuckets = (
  from: string | null,
  to: string | null,
  granularity: ChartGranularity,
): Bucket[] => {
  if (!from || !to) return [];

  const startDate = parseYmd(from);
  const endDate = parseYmd(to);
  if (startDate > endDate) return [];

  const buckets: Bucket[] = [];

  if (granularity === "daily") {
    let cursor = new Date(startDate);
    let idx = 0;
    while (cursor <= endDate) {
      const dateStr = formatYmd(cursor);
      buckets.push({
        key: `${dateStr}-${idx}`,
        label: cursor.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        start: dateStr,
        end: dateStr,
      });
      cursor = addDays(cursor, 1);
      idx++;
    }
    return buckets;
  }

  if (granularity === "weekly") {
    let cursor = startOfWeekMonday(startDate);
    let idx = 0;
    while (cursor <= endDate) {
      const weekEnd = addDays(cursor, 6);
      const clampedStart = cursor < startDate ? startDate : cursor;
      const clampedEnd = weekEnd > endDate ? endDate : weekEnd;
      const bucketStart = formatYmd(clampedStart);
      const bucketEnd = formatYmd(clampedEnd);
      buckets.push({
        key: `${bucketStart}-${idx}`,
        label: `${clampedStart.toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${clampedEnd.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`,
        start: bucketStart,
        end: bucketEnd,
      });
      cursor = addDays(cursor, 7);
      idx++;
    }
    return buckets;
  }

  if (granularity === "monthly") {
    let cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1, 12, 0, 0, 0);
    let idx = 0;
    while (cursor <= endDate) {
      const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 12, 0, 0, 0);
      const clampedStart = cursor < startDate ? startDate : cursor;
      const clampedEnd = monthEnd > endDate ? endDate : monthEnd;
      const bucketStart = formatYmd(clampedStart);
      const bucketEnd = formatYmd(clampedEnd);
      buckets.push({
        key: `${formatYmd(cursor)}-${idx}`,
        label: cursor.toLocaleDateString("en-US", { month: "short", year: "numeric" }),
        start: bucketStart,
        end: bucketEnd,
      });
      cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1, 12, 0, 0, 0);
      idx++;
    }
    return buckets;
  }

  // yearly
  let cursor = new Date(startDate.getFullYear(), 0, 1, 12, 0, 0, 0);
  let idx = 0;
  while (cursor <= endDate) {
    const yearEnd = new Date(cursor.getFullYear(), 11, 31, 12, 0, 0, 0);
    const clampedStart = cursor < startDate ? startDate : cursor;
    const clampedEnd = yearEnd > endDate ? endDate : yearEnd;
    const bucketStart = formatYmd(clampedStart);
    const bucketEnd = formatYmd(clampedEnd);
    buckets.push({
      key: `${formatYmd(cursor)}-${idx}`,
      label: String(cursor.getFullYear()),
      start: bucketStart,
      end: bucketEnd,
    });
    cursor = new Date(cursor.getFullYear() + 1, 0, 1, 12, 0, 0, 0);
    idx++;
  }
  return buckets;
};

export const resolveMemberRange = (
  rangePreset: MembersRangePreset,
  customFrom: string,
  customTo: string,
) => {
  if (rangePreset === "all") {
    return { from: null, to: null };
  }

  const now = new Date();
  const today = formatYmd(now);

  if (rangePreset === "custom") {
    return {
      from: customFrom || null,
      to: customTo || null,
    };
  }

  if (rangePreset === "day") {
    return { from: today, to: today };
  }

  if (rangePreset === "week") {
    const from = formatYmd(startOfWeekMonday(now));
    const to = formatYmd(endOfWeekSunday(now));
    return { from, to };
  }

  if (rangePreset === "month") {
    const from = formatYmd(new Date(now.getFullYear(), now.getMonth(), 1, 12, 0, 0, 0));
    return { from, to: today };
  }

  const from = formatYmd(new Date(now.getFullYear(), 0, 1, 12, 0, 0, 0));
  return { from, to: today };
};