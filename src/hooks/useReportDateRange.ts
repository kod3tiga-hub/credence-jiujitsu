import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { ReportRangePreset } from "@/types/report";
import { todayJakartaYmd } from "@/lib/format";
import { presetRange } from "@/lib/reportPeriod";

const DEFAULT_PRESET: ReportRangePreset = "month";
const PRESET_VALUES: ReportRangePreset[] = ["all", "day", "yesterday", "last_7_days", "week", "last_week", "month", "last_month", "year", "custom"];

const isIsoDate = (value: string | null) => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * The period in a report page's URL: `?reportRange=<preset>`, with `reportFrom` / `reportTo` for a
 * custom one (Ask opens a page on the period read from a question this way, `reportPeriodUrl()`).
 * A missing or unknown preset is this month. Resolve it with `presetRange()`.
 */
export function reportRangeFromSearch(params: URLSearchParams): { preset: ReportRangePreset; customFrom: string; customTo: string } {
  const rawPreset = params.get("reportRange");
  const rawFrom = params.get("reportFrom");
  const rawTo = params.get("reportTo");
  return {
    preset: rawPreset && PRESET_VALUES.includes(rawPreset as ReportRangePreset) ? (rawPreset as ReportRangePreset) : DEFAULT_PRESET,
    customFrom: isIsoDate(rawFrom) ? rawFrom! : "",
    customTo: isIsoDate(rawTo) ? rawTo! : "",
  };
}

/** A report page opened on one period, as a custom range. */
export const reportPeriodUrl = (path: string, range: { from: string; to: string }) =>
  `${path}${path.includes("?") ? "&" : "?"}reportRange=custom&reportFrom=${range.from}&reportTo=${range.to}`;

export function useReportDateRange() {
  const [searchParams, setSearchParams] = useSearchParams();

  const [rangePreset, setRangePreset] = useState<ReportRangePreset>(() => reportRangeFromSearch(searchParams).preset);
  const [customFrom, setCustomFrom] = useState(() => reportRangeFromSearch(searchParams).customFrom);
  const [customTo, setCustomTo] = useState(() => reportRangeFromSearch(searchParams).customTo);

  // A new address while the page is open (Ask opened on this same page) moves the period too.
  // Only an address that names a period: a tab switch that drops it keeps the one shown.
  useEffect(() => {
    if (!searchParams.get("reportRange")) return;
    const read = reportRangeFromSearch(searchParams);
    setRangePreset(read.preset);
    if (read.preset === "custom") {
      setCustomFrom(read.customFrom);
      setCustomTo(read.customTo);
    }
  }, [searchParams]);

  useEffect(() => {
    setSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams);
      nextParams.set("reportRange", rangePreset);

      if (rangePreset === "custom") {
        if (customFrom) nextParams.set("reportFrom", customFrom);
        else nextParams.delete("reportFrom");

        if (customTo) nextParams.set("reportTo", customTo);
        else nextParams.delete("reportTo");
      } else {
        nextParams.delete("reportFrom");
        nextParams.delete("reportTo");
      }

      if (nextParams.toString() === currentParams.toString()) {
        return currentParams;
      }

      return nextParams;
    }, { replace: true });
  }, [rangePreset, customFrom, customTo, setSearchParams]);

  const dateRange = useMemo(
    // Today's date is read in Asia/Jakarta (WIB), never from `toISOString()`.
    () => presetRange(rangePreset, todayJakartaYmd(), customFrom, customTo),
    [rangePreset, customFrom, customTo],
  );

  return {
    rangePreset,
    setRangePreset,
    customFrom,
    setCustomFrom,
    customTo,
    setCustomTo,
    dateRange,
  };
}
