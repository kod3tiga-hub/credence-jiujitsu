import { formatMeasure, type MeasureUnit } from "@/components/admin/measures/measures";

/**
 * Shared pieces of the dashboard's built-card charts, drawn like the Booking Trend and Member
 * Growth charts. SVG paint attributes cannot read a
 * CSS variable, so the series colours are written as hex, as `ACCENT_SVG` is on the dashboard.
 */

/**
 * Up to three lines share a chart. Each is told apart by its stroke too - solid, dashed,
 * dotted - so identity is never colour alone.
 */
export const SERIES_STYLES = [
  { color: "#8cb097", dash: undefined, width: 2.5, fillOpacity: 0.12 }, // sage accent, the primary series
  { color: "#ffffff", dash: "6 4", width: 2, fillOpacity: 0.06 }, // white dashed, as Booking Trend's Attended
  { color: "#60a5fa", dash: "2 4", width: 2, fillOpacity: 0 }, // gym-blue, the secondary chart series
] as const;

/** The value as a card and a tooltip write it (`formatMeasure`, shared with Ask). */
export const formatMeasureValue = (unit: MeasureUnit, value: number | null): string => formatMeasure(unit, value);

/** An axis label: short (`12 rb`, `1,5 jt`, `2 M` for rupiah; `1,2 rb` for a large count). */
export function formatAxisValue(unit: MeasureUnit, value: number): string {
  if (unit === "percent") return `${value.toLocaleString("id-ID")}%`;
  if (unit === "years") return value.toLocaleString("id-ID");
  const short = (n: number, size: number, suffix: string) =>
    `${(n / size).toLocaleString("id-ID", { maximumFractionDigits: 1 })} ${suffix}`;
  if (Math.abs(value) >= 1e9) return short(value, 1e9, "M");
  if (Math.abs(value) >= 1e6) return short(value, 1e6, "jt");
  if (Math.abs(value) >= 1e4 || (unit === "idr" && Math.abs(value) >= 1e3)) return short(value, 1e3, "rb");
  return value.toLocaleString("id-ID");
}

/** 0 and up to four steps of 1, 2 or 5 × 10ⁿ covering `max`; counts never step below 1. */
export function niceTicks(max: number, unit: MeasureUnit = "count"): number[] {
  if (!(max > 0)) return unit === "count" ? [0, 1, 2] : [0, 1];
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(unit === "count" ? 1 : 0, [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power);
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

/** The tooltip panel. */
export const CHART_TOOLTIP_CLS =
  "absolute z-10 rounded-md border border-border/70 bg-background/90 backdrop-blur px-3 py-2 text-xs shadow-lg pointer-events-none";

/**
 * Parts of a whole - stacked bars, a donut: five dark categorical colours in a fixed order, checked
 * against the card surface (#121212) for colour-blind contrast. A sixth group and beyond fold into a grey Other.
 */
export const CATEGORICAL = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181"] as const;
export const OTHER_COLOR = "#6b6b70";

/**
 * Each group's colour, by its name rather than its size - colour follows the group, so a group keeps
 * its colour when another overtakes it (never by rank).
 */
export function groupColors(groups: readonly { key: string; label: string }[], otherKey: string): Map<string, string> {
  const named = groups.filter((g) => g.key !== otherKey).sort((a, b) => a.label.localeCompare(b.label));
  const colors = new Map(named.map((g, i) => [g.key, CATEGORICAL[i % CATEGORICAL.length]] as [string, string]));
  colors.set(otherKey, OTHER_COLOR);
  return colors;
}
