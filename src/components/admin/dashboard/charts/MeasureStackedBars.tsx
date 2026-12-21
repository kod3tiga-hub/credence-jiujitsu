import { useState } from "react";
import { cn } from "@/lib/utils";
import type { MeasureUnit } from "@/components/admin/measures/measures";
import { OTHER_GROUP, type StackBucket, type StackGroup } from "@/components/admin/measures/measureSeries";
import { CHART_TOOLTIP_CLS, formatAxisValue, formatMeasureValue, groupColors, niceTicks } from "@/components/admin/dashboard/charts/chartKit";

const PLOT_H = 140;

/**
 * A built card's **stacked bars**: one column per day, week or month,
 * split by group, so the parts of each column add up to it. Drawn in HTML (crisp at any width): a 2 px
 * gap between parts and columns, rounded tops, one axis, a legend naming every colour.
 *
 * Hover or tap a column for its parts and total; a click on a part (or a second tap) opens the page on
 * that group and those dates - Other is several groups, so it opens the dates alone. From the keyboard
 * every column is a button: Enter opens its dates.
 */
export default function MeasureStackedBars({
  buckets,
  groups,
  unit,
  onPick,
}: {
  buckets: StackBucket[];
  groups: StackGroup[];
  unit: MeasureUnit;
  onPick?: (bucket: StackBucket, group: StackGroup | null) => void;
}) {
  const [active, setActive] = useState<number | null>(null);
  if (buckets.length === 0 || groups.length === 0) {
    return <div className="flex h-[120px] items-center justify-center text-sm text-muted-foreground">Nothing in this period</div>;
  }
  const colors = groupColors(groups, OTHER_GROUP);
  const ticks = niceTicks(Math.max(0, ...buckets.map((b) => b.total)), unit);
  const top = ticks[ticks.length - 1] || 1;
  const stride = buckets.length > 12 ? Math.ceil(buckets.length / 8) : 1;
  const value = (v: number) => formatMeasureValue(unit, v);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Groups">
        {groups.map((g) => (
          <span key={g.key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: colors.get(g.key) }} />
            {g.label}
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <div className="flex w-9 shrink-0 flex-col justify-between text-right text-[10px] text-muted-foreground" style={{ height: PLOT_H }}>
          {[...ticks].reverse().map((t) => (
            <span key={t} className="leading-none">
              {formatAxisValue(unit, t)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <div className="flex items-end gap-[2px] border-b border-border" style={{ height: PLOT_H }}>
            {buckets.map((b, i) => (
              <button
                key={b.key}
                type="button"
                aria-label={`${b.label}: ${value(b.total)}. ${groups.map((g) => `${g.label} ${value(b.parts[g.key] ?? 0)}`).join(", ")}`}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onClick={(event) => {
                  const key = (event.target as HTMLElement).dataset.group;
                  const touch = (event.nativeEvent as PointerEvent).pointerType === "touch";
                  // A tap shows the column first; a second tap (or a click) opens it.
                  if (touch && active !== i) return setActive(i);
                  onPick?.(b, groups.find((g) => g.key === key) ?? null);
                }}
                className="group flex h-full min-w-0 flex-1 flex-col justify-end focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="flex w-full flex-col-reverse gap-[2px] overflow-hidden rounded-t" style={{ height: `${(b.total / top) * 100}%` }}>
                  {groups.map((g) => {
                    const part = b.parts[g.key] ?? 0;
                    if (part <= 0) return null;
                    return (
                      <span
                        key={g.key}
                        data-group={g.key}
                        className={cn("w-full shrink-0 transition-opacity", active != null && active !== i && "opacity-60")}
                        style={{ flexGrow: part, flexBasis: 0, backgroundColor: colors.get(g.key) }}
                      />
                    );
                  })}
                </span>
              </button>
            ))}
          </div>
          <div className="relative mt-1 h-[14px] text-[10px] text-muted-foreground">
            {buckets.map((b, i) => {
              const last = i === buckets.length - 1;
              if (!last && i % stride !== 0) return null;
              if (!last && stride > 1 && buckets.length - 1 - i < stride) return null;
              const center = ((i + 0.5) / buckets.length) * 100;
              return (
                <span
                  key={b.key}
                  className={cn("absolute whitespace-nowrap", i === active && "font-semibold text-accent")}
                  style={{ left: last ? undefined : `${center}%`, right: last ? "0%" : undefined, transform: last ? undefined : "translateX(-50%)" }}
                >
                  {b.label}
                </span>
              );
            })}
          </div>
          {active != null && (
            <div
              role="status"
              className={CHART_TOOLTIP_CLS}
              style={active / buckets.length > 0.55 ? { top: 4, right: `${100 - (active / buckets.length) * 100}%` } : { top: 4, left: `${((active + 1) / buckets.length) * 100}%` }}
            >
              <div className="mb-1 font-medium text-muted-foreground">{buckets[active].label}</div>
              {groups.map((g) => (
                <div key={g.key} className="mt-0.5 flex items-center gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: colors.get(g.key) }} />
                  <span>
                    {g.label}: <strong>{value(buckets[active].parts[g.key] ?? 0)}</strong>
                  </span>
                </div>
              ))}
              <div className="mt-1 border-t border-border/60 pt-1">
                Total: <strong>{value(buckets[active].total)}</strong>
              </div>
              {onPick && <div className="mt-1 text-[10px] text-muted-foreground">Click a colour (or tap again) to open it</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
