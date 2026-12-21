import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import { buildFillPath, buildSmoothPath } from "@/lib/chartPath";
import type { MeasureUnit } from "@/components/admin/measures/measures";
import { CHART_TOOLTIP_CLS, SERIES_STYLES, formatAxisValue, formatMeasureValue, niceTicks } from "@/components/admin/dashboard/charts/chartKit";

const CW = 800;
const CH = 150;
const CP = { top: 8, right: 8, bottom: 8, left: 8 };
const DISPLAY_H = 120;

export interface LineSeries {
  key: string;
  label: string;
  /** One value per point; null where it cannot be counted (a ratio over nothing). */
  values: (number | null)[];
}

/**
 * A built card's **line over time**, drawn like Booking Trend: one y-axis (every
 * line has the same unit), HTML axis labels, a smooth line clipped to the plot, a dashed crosshair
 * and a tooltip on hover.
 *
 * - **Hover / tap** shows the value and dates; a **click** (or a second tap on a phone) opens the
 *   page on that point (`onPick`). The chart is reachable by keyboard: arrows move the point, Enter
 *   opens.
 * - With more than one line, each **legend** name hides or shows its line (never the last one);
 *   this is not saved, so the card opens with every line again.
 */
export default function MeasureLineChart({
  points,
  series,
  unit,
  onPick,
}: {
  points: { key: string; label: string; dates: string }[];
  series: LineSeries[];
  unit: MeasureUnit;
  onPick?: (index: number, seriesKey: string) => void;
}) {
  const clipId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const areaRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const shown = series.filter((s) => !hidden.has(s.key));

  if (points.length === 0) {
    return <div className="flex h-[120px] items-center justify-center text-sm text-muted-foreground">Nothing in this period</div>;
  }

  const plotW = CW - CP.left - CP.right;
  const plotH = CH - CP.top - CP.bottom;
  const max = Math.max(0, ...shown.flatMap((s) => s.values.map((v) => v ?? 0)));
  const ticks = niceTicks(max, unit);
  const top = ticks[ticks.length - 1] || 1;
  const toX = (i: number) => CP.left + (points.length > 1 ? (i / (points.length - 1)) * plotW : plotW / 2);
  const toY = (v: number) => Math.max(CP.top, Math.min(CP.top + plotH, CP.top + plotH - (v / top) * plotH));
  const bottomY = CP.top + plotH;
  const dense = points.length > 15;
  const stride = dense ? Math.ceil(points.length / 8) : 1;
  const yPadTop = Math.round((CP.top / CH) * DISPLAY_H);
  const yPadBot = Math.round(((CH - CP.top - plotH) / CH) * DISPLAY_H);

  const nearest = (clientX: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return null;
    const x = ((clientX - rect.left) / rect.width) * CW;
    let best = 0;
    points.forEach((_, i) => {
      if (Math.abs(toX(i) - x) < Math.abs(toX(best) - x)) best = i;
    });
    return best;
  };

  /** The line under the pointer at that point (the nearest by height); the first line from the keyboard. */
  const lineAt = (index: number, clientY?: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (clientY == null || !rect || rect.height <= 0 || shown.length < 2) return shown[0]?.key ?? series[0].key;
    const y = ((clientY - rect.top) / rect.height) * CH;
    return shown.reduce((best, s) => (Math.abs(toY(s.values[index] ?? 0) - y) < Math.abs(toY(best.values[index] ?? 0) - y) ? s : best)).key;
  };
  const pick = (index: number, clientY?: number) => onPick?.(index, lineAt(index, clientY));

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    const index = nearest(event.clientX);
    if (index == null) return;
    // A tap shows the point; a second tap on the same point opens it. A mouse click opens at once.
    if (event.pointerType === "mouse" || active === index) pick(index, event.clientY);
    setActive(index);
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      setActive((i) => Math.max(0, Math.min(points.length - 1, (i ?? (step > 0 ? -1 : points.length)) + step)));
    } else if ((event.key === "Enter" || event.key === " ") && active != null) {
      event.preventDefault();
      pick(active);
    } else if (event.key === "Escape") {
      setActive(null);
    }
  };

  const tooltipSide = (() => {
    if (active == null || !areaRef.current) return {};
    const width = areaRef.current.clientWidth;
    const px = (toX(active) / CW) * width;
    return px > width * 0.58 ? { top: "4px", right: `${width - px + 8}px` } : { top: "4px", left: `${px + 8}px` };
  })();

  const styleOf = (key: string) => SERIES_STYLES[series.findIndex((s) => s.key === key)] ?? SERIES_STYLES[0];
  const pathsOf = (s: LineSeries) => {
    const pts = s.values.map((v, i) => ({ x: toX(i), y: toY(v ?? 0) }));
    const allZero = s.values.every((v) => !v);
    const flat = `M ${toX(0).toFixed(1)} ${bottomY.toFixed(1)} L ${toX(points.length - 1).toFixed(1)} ${bottomY.toFixed(1)}`;
    return { pts, line: allZero ? flat : buildSmoothPath(pts, bottomY), fill: allZero ? "" : buildFillPath(pts, bottomY, true) };
  };

  return (
    <div>
      {series.length > 1 && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" role="group" aria-label="Lines">
          {series.map((s) => {
            const style = styleOf(s.key);
            const off = hidden.has(s.key);
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={!off}
                title={off ? "Show this line" : "Hide this line"}
                // At least one line always stays.
                disabled={!off && shown.length === 1}
                onClick={() =>
                  setHidden((current) => {
                    const next = new Set(current);
                    if (next.has(s.key)) next.delete(s.key);
                    else next.add(s.key);
                    return next;
                  })
                }
                className={cn("flex items-center gap-1.5 transition-opacity duration-150 disabled:cursor-default", off && "opacity-40 line-through")}
              >
                <span
                  className="inline-block w-4 shrink-0"
                  style={{ height: 0, borderTop: `2px ${style.dash ? "dashed" : "solid"} ${style.color}` }}
                />
                {s.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex gap-2">
        <div
          className="flex w-9 shrink-0 flex-col justify-between text-right text-[10px] text-muted-foreground"
          style={{ height: DISPLAY_H, paddingTop: yPadTop, paddingBottom: yPadBot }}
        >
          {[...ticks].reverse().map((t) => (
            <span key={t}>{formatAxisValue(unit, t)}</span>
          ))}
        </div>

        <div ref={areaRef} className="relative min-w-0 flex-1">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CW} ${CH}`}
            className="h-[120px] w-full cursor-pointer touch-manipulation rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            preserveAspectRatio="none"
            tabIndex={0}
            role="img"
            aria-label={`${series.map((s) => s.label).join(", ")} over ${points.length} points. Use the arrow keys to read each point and Enter to open it.`}
            onPointerMove={(e) => e.pointerType === "mouse" && setActive(nearest(e.clientX))}
            onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
            onPointerDown={onPointerDown}
            onKeyDown={onKeyDown}
            onBlur={() => setActive(null)}
          >
            <defs>
              <clipPath id={clipId}>
                <rect x={CP.left} y={CP.top - 6} width={plotW + CP.right} height={plotH + 9} />
              </clipPath>
            </defs>
            {ticks.map((t) => (
              <line key={t} x1={CP.left} y1={toY(t)} x2={CW - CP.right} y2={toY(t)} stroke="hsl(var(--border))" strokeWidth="1" />
            ))}
            <g clipPath={`url(#${clipId})`}>
              {shown.map((s) => {
                const style = styleOf(s.key);
                const { line, fill } = pathsOf(s);
                return (
                  <g key={s.key}>
                    {style.fillOpacity > 0 && <path d={fill} fill={style.color} fillOpacity={style.fillOpacity} stroke="none" />}
                    <path
                      d={line}
                      fill="none"
                      stroke={style.color}
                      strokeWidth={dense ? 2 : style.width}
                      strokeDasharray={style.dash}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}
            </g>
            {active != null && (
              <line x1={toX(active)} y1={CP.top} x2={toX(active)} y2={bottomY} stroke="hsl(var(--accent))" strokeDasharray="4 4" opacity={0.8} />
            )}
            {!dense &&
              shown.map((s) =>
                s.values.map((v, i) => (
                  <circle
                    key={`${s.key}-${i}`}
                    cx={toX(i)}
                    cy={toY(v ?? 0)}
                    r={3}
                    fill={styleOf(s.key).color}
                    stroke="hsl(var(--background))"
                    strokeWidth="1.5"
                  />
                )),
              )}
            {active != null &&
              shown.map((s) => (
                <circle
                  key={s.key}
                  cx={toX(active)}
                  cy={toY(s.values[active] ?? 0)}
                  r={5}
                  fill={styleOf(s.key).color}
                  stroke="hsl(var(--background))"
                  strokeWidth="2"
                />
              ))}
          </svg>

          <div className="relative mt-1 h-[14px] text-[10px] text-muted-foreground">
            {points.map((p, i) => {
              const last = i === points.length - 1;
              if (!last && i % stride !== 0) return null;
              // The last label always shows; one just before it would collide.
              if (!last && dense && points.length - 1 - i < stride) return null;
              return (
                <span
                  key={p.key}
                  className={cn("absolute whitespace-nowrap", i === active && "font-semibold text-accent")}
                  style={{
                    left: last ? undefined : `${(toX(i) / CW) * 100}%`,
                    right: last ? "0%" : undefined,
                    transform: i === 0 || last ? undefined : "translateX(-50%)",
                  }}
                >
                  {p.label}
                </span>
              );
            })}
          </div>

          {active != null && (
            <div className={CHART_TOOLTIP_CLS} style={tooltipSide} role="status">
              <div className="mb-1 font-medium text-muted-foreground">{points[active].dates}</div>
              {shown.map((s) => (
                <div key={s.key} className="mt-0.5 flex items-center gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: styleOf(s.key).color }} />
                  <span>
                    {series.length > 1 ? `${s.label}: ` : ""}
                    <strong>{formatMeasureValue(unit, s.values[active])}</strong>
                  </span>
                </div>
              ))}
              {onPick && <div className="mt-1 text-[10px] text-muted-foreground">Click (or tap again) to open these records</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
