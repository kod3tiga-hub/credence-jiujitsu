import { useEffect, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ThemedDatePicker from "@/components/ui/themed-date-picker";
import { cn } from "@/lib/utils";
import type { ReportRangePreset } from "@/types/report";
import { FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { formatReportPeriod } from "@/lib/reportExport";

const PRESETS: { value: ReportRangePreset; label: string }[] = [
  { value: "all",        label: "All Time" },
  { value: "day",        label: "Today" },
  { value: "yesterday",  label: "Yesterday" },
  { value: "last_7_days", label: "Last 7 Days" },
  { value: "week",       label: "This Week" },
  { value: "last_week",  label: "Last Week" },
  { value: "month",      label: "This Month" },
  { value: "last_month", label: "Last Month" },
  { value: "year",       label: "This Year" },
  { value: "custom",     label: "Custom" },
];

type Props = {
  rangePreset: ReportRangePreset;
  onRangePresetChange: (value: ReportRangePreset) => void;
  customFrom: string;
  customTo: string;
  onCustomFromChange: (value: string) => void;
  onCustomToChange: (value: string) => void;
  resolvedFrom?: string;
  resolvedTo?: string;
  onReset?: () => void;
};

export function ReportDateRangeFilter({
  rangePreset,
  onRangePresetChange,
  customFrom,
  customTo,
  onCustomFromChange,
  onCustomToChange,
  resolvedFrom = "",
  resolvedTo = "",
  onReset,
}: Props) {
  const isCustom = rangePreset === "custom";
  const [pendingFrom, setPendingFrom] = useState(customFrom);
  const [pendingTo,   setPendingTo]   = useState(customTo);

  useEffect(() => {
    setPendingFrom(customFrom);
    setPendingTo(customTo);
  }, [customFrom, customTo]);

  const canApply    = isCustom && !!pendingFrom && !!pendingTo && pendingFrom <= pendingTo;
  const displayFrom = isCustom ? pendingFrom : resolvedFrom;
  const displayTo   = isCustom ? pendingTo   : resolvedTo;
  const isDefault   = rangePreset === "month";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={rangePreset} onValueChange={(v) => onRangePresetChange(v as ReportRangePreset)}>
        <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "h-9 w-[140px] text-xs")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PRESETS.map((p) => (
            <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="flex items-center gap-2">
        {/* A preset's dates are fixed, so they read as plain text; the date pickers only
            appear for Custom (two greyed-out fields looked like broken inputs). */}
        {isCustom ? (
          <>
            <ThemedDatePicker
              ariaLabel="From"
              className="w-[140px] text-xs"
              value={displayFrom}
              onChange={setPendingFrom}
              maxDate={pendingTo || undefined}
              placeholder="From"
            />
            <span className="text-muted-foreground/40 text-xs select-none">→</span>
            <ThemedDatePicker
              ariaLabel="To"
              className="w-[140px] text-xs"
              value={displayTo}
              onChange={setPendingTo}
              minDate={pendingFrom || undefined}
              placeholder="To"
            />
          </>
        ) : (
          (displayFrom || displayTo) && (
            <span className="text-xs font-semibold text-foreground/85 tabular-nums">
              {formatReportPeriod({ from: displayFrom || null, to: displayTo || null })}
            </span>
          )
        )}
        {isCustom && canApply && (
          <button
            type="button"
            onClick={() => { onCustomFromChange(pendingFrom); onCustomToChange(pendingTo); }}
            className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-background hover:bg-accent/90 transition-colors"
          >
            Apply
          </button>
        )}
        {!isDefault && onReset && (
          <button
            type="button"
            onClick={onReset}
            className="rounded-xl bg-card border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
