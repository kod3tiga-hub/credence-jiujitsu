import { useState } from "react";
import { cn } from "@/lib/utils";
import type { MeasureUnit } from "@/components/admin/measures/measures";
import type { HeatCell } from "@/components/admin/measures/measureSeries";
import { CHART_TOOLTIP_CLS, SERIES_STYLES, formatMeasureValue } from "@/components/admin/dashboard/charts/chartKit";

/** The sage accent as rgb, for the cells' one-hue ramp. */
const SAGE = "140, 176, 151";

/** A cell's fill: one hue, from almost the card (nothing) to full sage (the busiest cell): one sequential hue, never a rainbow. */
const cellFill = (value: number, max: number) => (value <= 0 || max <= 0 ? "hsl(var(--muted) / 0.35)" : `rgba(${SAGE}, ${0.2 + 0.8 * (value / max)})`);

/**
 * A built card's **day × hour heatmap**: when the academy is busiest.
 * Rows are weekdays (Monday first), columns start hours in Jakarta time, each cell shaded by its count
 * on one hue. Every cell is a button: hover or focus shows the day, hour and value (also its accessible
 * name, so the tooltip is never the only place to read it); a click, or a second tap, opens the page on
 * that weekday and hour. Scrolls sideways inside the card on a narrow phone, never the page.
 */
export default function MeasureHeatmap({
  days,
  hours,
  cells,
  max,
  unit,
  onPick,
}: {
  days: { key: string; label: string }[];
  hours: string[];
  cells: HeatCell[];
  max: number;
  unit: MeasureUnit;
  onPick?: (cell: HeatCell) => void;
}) {
  const [active, setActive] = useState<HeatCell | null>(null);
  if (hours.length === 0) {
    return <div className="flex h-[120px] items-center justify-center text-sm text-muted-foreground">Nothing in this period</div>;
  }
  const at = (day: string, hour: string) => cells.find((c) => c.day === day && c.hour === hour)!;
  const dayLabel = (key: string) => days.find((d) => d.key === key)?.label ?? key;
  const line = (c: HeatCell) => `${dayLabel(c.day)} ${c.hour}:00 — ${formatMeasureValue(unit, c.value)}`;

  return (
    <div className="relative">
      <div className="overflow-x-auto">
        <table className="min-w-[320px] border-separate" style={{ borderSpacing: 2 }}>
          <thead>
            <tr>
              <th className="w-9" />
              {hours.map((h) => (
                <th key={h} scope="col" className="px-0 text-center text-[10px] font-normal text-muted-foreground">
                  {Number(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.key}>
                <th scope="row" className="pr-1 text-left text-[10px] font-normal text-muted-foreground">
                  {d.label.slice(0, 3)}
                </th>
                {hours.map((h) => {
                  const cell = at(d.key, h);
                  const isActive = active?.day === d.key && active?.hour === h;
                  return (
                    <td key={h} className="p-0">
                      <button
                        type="button"
                        aria-label={`${line(cell)}${onPick ? ". Open these records" : ""}`}
                        title={line(cell)}
                        onMouseEnter={() => setActive(cell)}
                        onMouseLeave={() => setActive(null)}
                        onFocus={() => setActive(cell)}
                        onBlur={() => setActive(null)}
                        onClick={(event) => {
                          const touch = (event.nativeEvent as PointerEvent).pointerType === "touch";
                          if (touch && !isActive) return setActive(cell);
                          onPick?.(cell);
                        }}
                        className={cn(
                          "block h-6 w-full min-w-[18px] rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                          isActive && "ring-2 ring-foreground/70",
                        )}
                        style={{ backgroundColor: cellFill(cell.value, max) }}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
        <span>Start hour, Jakarta time</span>
        <span className="flex items-center gap-1.5">
          Fewer
          <span
            className="h-2 w-16 rounded-sm"
            style={{ background: `linear-gradient(to right, rgba(${SAGE}, 0.2), ${SERIES_STYLES[0].color})` }}
          />
          More{max > 0 ? ` (${formatMeasureValue(unit, max)})` : ""}
        </span>
      </div>
      {active && (
        <div className={cn(CHART_TOOLTIP_CLS, "right-0 top-0")} role="status">
          <div className="font-medium">{line(active)}</div>
          {onPick && <div className="mt-1 text-[10px] text-muted-foreground">Click (or tap again) to open these records</div>}
        </div>
      )}
    </div>
  );
}
