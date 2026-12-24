import { BarChart3, Hash, LineChart, List, PieChart, Rows3, TrendingUp } from "lucide-react";
import { measureValue, type Measure, type MeasureContext } from "@/components/admin/measures/measures";
import { isDatedMeasure, measureGroups, measureHeatmap, measureSeries, measureStacks } from "@/components/admin/measures/measureSeries";
import type { ShowOption } from "@/components/admin/dashboard/builtCards";
import { CATEGORICAL, SERIES_STYLES, formatMeasureValue, groupColors } from "@/components/admin/dashboard/charts/chartKit";

const W = 96;
const H = 44;
const SAGE = SERIES_STYLES[0].color;

/** The show's icon, when there is no data to draw it from (still loading, or a count without records). */
const ICONS = { number: Hash, number_change: TrendingUp, line: LineChart, bars: BarChart3, stacked: BarChart3, donut: PieChart, heatmap: Rows3, list: List } as const;

/**
 * A **small picture of one show**, drawn from the measure's real data: the Show as step offers each show this way, so the admin picks by looking. Decorative - the
 * choice's label is its accessible name - and cheap: drawn from the data the menu already loaded for
 * the chosen period; no data yet draws the show's icon.
 */
export default function ShowPicture({
  option,
  measure,
  data,
  ctx,
  count,
}: {
  option: ShowOption;
  measure: Measure;
  /** The measure's records source, loaded for the chosen period; undefined while loading or for a count. */
  data: unknown;
  ctx: MeasureContext | null;
  /** The measure's number, for a count measure that has no records to draw from. */
  count?: number | null;
}) {
  const fallback = () => {
    const Icon = ICONS[option.show as keyof typeof ICONS] ?? Hash;
    return <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />;
  };
  const frame = (child: React.ReactNode) => (
    <span className="flex h-12 w-24 items-center justify-center overflow-hidden rounded-lg bg-muted/30" aria-hidden="true">
      {child}
    </span>
  );

  if (option.show === "number" || option.show === "number_change") {
    const value = measure.kind === "records" && data != null && ctx ? measureValue(measure, data, ctx) : count;
    if (value === undefined) return frame(fallback());
    return frame(
      <span className="font-display text-base font-black tabular-nums">
        {formatMeasureValue(measure.unit, value)}
        {option.show === "number_change" && <span className="ml-1 text-[10px] text-accent">▲</span>}
      </span>,
    );
  }
  if (option.show === "list") {
    return frame(
      <span className="flex w-16 flex-col gap-1.5">
        {[1, 0.7, 0.85].map((w, i) => (
          <span key={i} className="h-1.5 rounded bg-muted-foreground/40" style={{ width: `${w * 100}%` }} />
        ))}
      </span>,
    );
  }
  if (measure.kind !== "records" || data == null || !ctx) return frame(fallback());

  if (option.show === "line" && isDatedMeasure(measure)) {
    const values = measureSeries(measure, data, ctx).map((b) => b.value ?? 0);
    if (values.length < 2) return frame(fallback());
    const max = Math.max(1, ...values);
    const pts = values.map((v, i) => `${(i / (values.length - 1)) * (W - 8) + 4},${H - 4 - (v / max) * (H - 8)}`).join(" ");
    return frame(
      <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full">
        <polyline points={pts} fill="none" stroke={SAGE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      </svg>,
    );
  }
  if ((option.show === "bars" || option.show === "donut") && option.groupBy) {
    const groups = measureGroups(measure, data, ctx, option.groupBy).filter((g) => (g.value ?? 0) > 0);
    if (groups.length === 0) return frame(fallback());
    if (option.show === "donut") {
      const total = groups.reduce((s, g) => s + (g.value ?? 0), 0);
      const colors = groupColors(groups, "");
      const c = 2 * Math.PI * 14;
      let at = 0;
      return frame(
        <svg viewBox="0 0 40 40" className="h-10 w-10 -rotate-90">
          {groups.map((g) => {
            const len = ((g.value ?? 0) / total) * c;
            const el = <circle key={g.key} cx="20" cy="20" r="14" fill="none" stroke={colors.get(g.key)} strokeWidth="7" strokeDasharray={`${len} ${c}`} strokeDashoffset={-at} />;
            at += len;
            return el;
          })}
        </svg>,
      );
    }
    const top = groups.slice(0, 4);
    const max = Math.max(1, ...top.map((g) => g.value ?? 0));
    return frame(
      <span className="flex w-16 flex-col gap-1">
        {top.map((g) => (
          <span key={g.key} className="h-1.5 rounded" style={{ width: `${Math.max(8, ((g.value ?? 0) / max) * 100)}%`, backgroundColor: SAGE }} />
        ))}
      </span>,
    );
  }
  if (option.show === "stacked" && option.groupBy && isDatedMeasure(measure)) {
    const { buckets, groups } = measureStacks(measure, data, ctx, option.groupBy);
    const shown = buckets.slice(-8);
    const max = Math.max(1, ...shown.map((b) => b.total));
    const colors = groupColors(groups, "__other__");
    if (shown.length === 0) return frame(fallback());
    return frame(
      <span className="flex h-9 items-end gap-[2px]">
        {shown.map((b) => (
          <span key={b.key} className="flex w-2 flex-col-reverse" style={{ height: `${(b.total / max) * 100}%` }}>
            {groups.map((g) => (
              <span key={g.key} style={{ flexGrow: b.parts[g.key] ?? 0, flexBasis: 0, backgroundColor: colors.get(g.key) ?? CATEGORICAL[0] }} />
            ))}
          </span>
        ))}
      </span>,
    );
  }
  if (option.show === "heatmap") {
    const heat = measureHeatmap(measure, data, ctx);
    if (heat.hours.length === 0) return frame(fallback());
    return frame(
      <span className="grid gap-[1px]" style={{ gridTemplateColumns: `repeat(${Math.min(heat.hours.length, 14)}, 5px)` }}>
        {heat.days.flatMap((d) =>
          heat.hours.slice(0, 14).map((h) => {
            const v = heat.cells.find((c) => c.day === d.key && c.hour === h)?.value ?? 0;
            return <span key={`${d.key}${h}`} className="h-[5px] w-[5px] rounded-[1px]" style={{ backgroundColor: v > 0 ? `rgba(140,176,151,${0.25 + 0.75 * (v / Math.max(1, heat.max))})` : "hsl(var(--muted) / 0.5)" }} />;
          }),
        )}
      </span>,
    );
  }
  return frame(fallback());
}
