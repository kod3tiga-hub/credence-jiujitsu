import { useState } from "react";
import { cn } from "@/lib/utils";
import type { MeasureUnit } from "@/components/admin/measures/measures";
import { formatMeasureValue, groupColors } from "@/components/admin/dashboard/charts/chartKit";

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
}

const R = 38;
const CIRCUMFERENCE = 2 * Math.PI * R;

/**
 * A built card's **donut**, drawn like the memberships donut: at most five slices (with more groups the card shows bars), the total in
 * the centre, a legend naming each slice with its value and share. Every legend row is a button that
 * opens the page on that group; hovering or focusing a row or a slice shows that slice in the centre.
 */
export default function MeasureDonut({
  slices,
  unit,
  onPick,
}: {
  slices: DonutSlice[];
  unit: MeasureUnit;
  onPick?: (slice: DonutSlice) => void;
}) {
  const [active, setActive] = useState<string | null>(null);
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (slices.length === 0 || total <= 0) {
    return <div className="flex h-[120px] items-center justify-center text-sm text-muted-foreground">Nothing in this period</div>;
  }
  const colors = groupColors(slices, "");
  let offset = 0;
  const arcs = slices.map((slice) => {
    const length = (slice.value / total) * CIRCUMFERENCE;
    const arc = { slice, dash: `${Math.max(0, length - 1.5)} ${CIRCUMFERENCE}`, offset: -offset };
    offset += length;
    return arc;
  });
  const shown = slices.find((s) => s.key === active) ?? null;
  const share = (v: number) => `${((v / total) * 100).toFixed(0)}%`;

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
          {arcs.map(({ slice, dash, offset: o }) => (
            <circle
              key={slice.key}
              cx="50"
              cy="50"
              r={R}
              fill="none"
              stroke={colors.get(slice.key)}
              strokeWidth={active === slice.key ? 15 : 13}
              strokeDasharray={dash}
              strokeDashoffset={o}
              className={cn("cursor-pointer transition-opacity", active && active !== slice.key && "opacity-50")}
              onMouseEnter={() => setActive(slice.key)}
              onMouseLeave={() => setActive(null)}
              onClick={() => onPick?.(slice)}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          {shown ? (
            <>
              <span className="text-2xl font-display font-black leading-none tabular-nums tracking-[-0.015em]">{share(shown.value)}</span>
              <span className="mt-1 w-[72px] truncate text-[9px] text-muted-foreground">{shown.label}</span>
            </>
          ) : (
            <>
              <span className="text-3xl font-display font-black leading-none tabular-nums tracking-[-0.015em]">
                {unit === "count" ? total.toLocaleString("id-ID") : formatMeasureValue(unit, total)}
              </span>
              <span className="text-[11px] text-muted-foreground">in total</span>
            </>
          )}
        </div>
      </div>
      <ul className="w-full min-w-0 space-y-0.5" aria-label="Slices">
        {slices.map((slice) => (
          <li key={slice.key}>
            <button
              type="button"
              onClick={() => onPick?.(slice)}
              onMouseEnter={() => setActive(slice.key)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(slice.key)}
              onBlur={() => setActive(null)}
              disabled={!onPick}
              aria-label={`${slice.label}: ${formatMeasureValue(unit, slice.value)}, ${share(slice.value)}${onPick ? ". Open these records" : ""}`}
              className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-xs transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default"
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: colors.get(slice.key) }} />
              <span className="min-w-0 flex-1 truncate text-foreground">{slice.label}</span>
              <span className="font-semibold tabular-nums text-foreground">{formatMeasureValue(unit, slice.value)}</span>
              <span className="w-9 text-right tabular-nums text-muted-foreground">{share(slice.value)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
