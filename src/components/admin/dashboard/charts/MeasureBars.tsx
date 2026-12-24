import type { MeasureUnit } from "@/components/admin/measures/measures";
import { SERIES_STYLES, formatMeasureValue } from "@/components/admin/dashboard/charts/chartKit";

export interface BarItem {
  key: string;
  label: string;
  /** null when it cannot be worked out (a rate over no bookings): written "-", no bar. */
  value: number | null;
}

/**
 * A built card's **bars by group**: one horizontal bar per group,
 * so a class or coach name stays readable at phone width. Each bar is a button: its value is written
 * beside it (the tooltip is never the only place to read it), hover or focus says what a click
 * opens, and a click opens the page on that group's records (`onPick`). One series, one colour -
 * the bar's length carries the value (no rainbow); 4 px rounded ends.
 */
export default function MeasureBars({ bars, unit, onPick }: { bars: BarItem[]; unit: MeasureUnit; onPick?: (bar: BarItem) => void }) {
  if (bars.length === 0) {
    return <div className="flex h-[120px] items-center justify-center text-sm text-muted-foreground">Nothing in this period</div>;
  }
  const max = Math.max(1, ...bars.map((b) => b.value ?? 0));
  return (
    <ul className="space-y-0.5" aria-label="Bars">
      {bars.map((bar) => {
        const value = formatMeasureValue(unit, bar.value);
        return (
          <li key={bar.key}>
            <button
              type="button"
              onClick={() => onPick?.(bar)}
              disabled={!onPick}
              title={`${bar.label}: ${value}${onPick ? " — click to open these records" : ""}`}
              aria-label={`${bar.label}: ${value}${onPick ? ". Open these records" : ""}`}
              className="group grid w-full grid-cols-[minmax(0,38%)_1fr_auto] items-center gap-2 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default"
            >
              <span className="truncate text-xs text-foreground">{bar.label}</span>
              <span className="relative h-3 rounded bg-muted/40">
                <span
                  className="absolute inset-y-0 left-0 rounded transition-opacity group-hover:opacity-90"
                  style={{ width: `${Math.max((bar.value ?? 0) > 0 ? 2 : 0, ((bar.value ?? 0) / max) * 100)}%`, backgroundColor: SERIES_STYLES[0].color }}
                />
              </span>
              <span className="text-xs font-semibold tabular-nums text-foreground">{value}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
