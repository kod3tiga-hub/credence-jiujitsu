import { useMemo, useRef, useState, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { buildSmoothPath, buildFillPath } from "@/lib/chartPath";
import ReportSegmentToggle from "./ReportSegmentToggle";

type GrowthPoint = {
  period: string;
  cumulativeAllTime: number;
  activeMembers: number;
};

type ChartGranularity = "daily" | "weekly" | "monthly" | "yearly";

type MemberGrowthChartProps = {
  data: GrowthPoint[];
  cumulativeColor: string;
  activeColor: string;
  granularity: ChartGranularity;
  granularityOptions?: ChartGranularity[];
  onGranularityChange?: (g: ChartGranularity) => void;
};

const CHART_WIDTH = 1000;
const CHART_HEIGHT = 300;
const RENDER_HEIGHT = 300;
const PADDING = { top: 16, right: 18, bottom: 22, left: 50 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const buildNiceTicks = (rawMax: number): { ticks: number[]; scaleMax: number } => {
  if (rawMax <= 0) return { ticks: [0, 1, 2, 3, 4, 5], scaleMax: 5 };
  const rough = rawMax / 4;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / pow;
  const niceStep = Math.max(1, (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * pow);
  const scaleMax = (Math.floor(rawMax / niceStep) + 1) * niceStep;
  const count = Math.round(scaleMax / niceStep);
  return {
    ticks: Array.from({ length: count + 1 }, (_, i) => i * niceStep),
    scaleMax,
  };
};

const GRANULARITY_LABELS: Record<ChartGranularity, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
};

export default function MemberGrowthChart({ data, cumulativeColor, activeColor, granularity, granularityOptions, onGranularityChange }: MemberGrowthChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const plotWidth = CHART_WIDTH - PADDING.left - PADDING.right;
  const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;

  const cumulativeValues = useMemo(() => data.map((item) => item.cumulativeAllTime), [data]);
  const activeValues = useMemo(() => data.map((item) => item.activeMembers), [data]);
  const rawMax = Math.max(1, ...cumulativeValues, ...activeValues);
  const { ticks, scaleMax: paddedMax } = useMemo(() => buildNiceTicks(rawMax), [rawMax]);

  // Density flags - fewer labels when there are many points
  const isDense = data.length > 15;
  const labelStride = isDense ? Math.ceil(data.length / 8) : 1;
  const isLabeledIndex = (i: number) => i % labelStride === 0 || i === data.length - 1;

  const points = useMemo(() => {
    const toY = (value: number) => PADDING.top + plotHeight - (value / paddedMax) * plotHeight;
    const getX = (index: number) => {
      if (data.length <= 1) return PADDING.left + plotWidth / 2;
      return PADDING.left + index * (plotWidth / (data.length - 1));
    };

    return data.map((item, index) => ({
      ...item,
      index,
      x: getX(index),
      cumulativeY: toY(item.cumulativeAllTime),
      activeY: toY(item.activeMembers),
    }));
  }, [data, plotWidth, plotHeight, paddedMax]);

  const bottomY = PADDING.top + plotHeight;

  const cumulativePath = useMemo(() => (points.length === 0 ? "" : buildSmoothPath(points.map((p) => ({ x: p.x, y: p.cumulativeY })))), [points]);
  const activePath = useMemo(() => (points.length === 0 ? "" : buildSmoothPath(points.map((p) => ({ x: p.x, y: p.activeY })))), [points]);
  const cumulativeFill = useMemo(() => (points.length === 0 ? "" : buildFillPath(points.map((p) => ({ x: p.x, y: p.cumulativeY })), bottomY)), [points, bottomY]);

  const hoveredPoint = hoveredIndex != null ? points[hoveredIndex] : null;

  const tooltipStyle = useMemo(() => {
    if (!hoveredPoint || !containerRef.current) return {};
    const cw = containerRef.current.clientWidth;
    const svgW = cw - 24; // container has px-3 (12px) on each side
    const px = 12 + (hoveredPoint.x / CHART_WIDTH) * svgW;
    const py = (Math.min(hoveredPoint.cumulativeY, hoveredPoint.activeY) / CHART_HEIGHT) * RENDER_HEIGHT;
    const flipLeft = px > cw * 0.55;
    return {
      top: `${Math.max(8, py - 12)}px`,
      ...(flipLeft ? { right: `${cw - px + 12}px` } : { left: `${px + 12}px` }),
    };
  }, [hoveredPoint]);

  const handleMouseMove = (event: MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current || points.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;

    const mouseRatioX = (event.clientX - rect.left) / rect.width;
    const svgX = clamp(mouseRatioX * CHART_WIDTH, PADDING.left, CHART_WIDTH - PADDING.right);

    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    points.forEach((point) => {
      const distance = Math.abs(point.x - svgX);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = point.index;
      }
    });

    setHoveredIndex(nearestIndex);
  };

  const showToggle = granularityOptions && granularityOptions.length > 1 && onGranularityChange;

  return (
    <div data-help="reports-growth-chart" className="bg-card rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-5 pt-5 pb-3 flex-wrap">
        <h2 className="text-base font-black tracking-wide text-foreground">MEMBERSHIP GROWTH</h2>

        <div className="flex items-center gap-4">
          <span className="hidden md:inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.18em] uppercase text-muted-foreground/45 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: cumulativeColor }} />
            Cumulative Total
            <span className="mx-0.5 text-muted-foreground/30">+</span>
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: activeColor }} />
            Active Training
          </span>

          {showToggle && (
            <ReportSegmentToggle
              data-help="reports-granularity"
              value={granularity}
              options={granularityOptions!.map((opt) => ({ value: opt, label: GRANULARITY_LABELS[opt] }))}
              onChange={(value) => onGranularityChange!(value)}
            />
          )}
        </div>
      </div>

      {data.length === 0 ? (
        <div className="mx-5 mb-5 h-[260px] rounded-xl bg-white/[0.02] flex items-center justify-center text-sm text-muted-foreground">
          No member growth data available.
        </div>
      ) : (
        <div ref={containerRef} className="relative px-3 pb-3">
          {/* Y-axis labels as HTML (avoids SVG text stretch with preserveAspectRatio=none) */}
          <div className="absolute left-3 top-0 pointer-events-none" style={{ width: PADDING.left - 6, height: RENDER_HEIGHT }}>
            {ticks.map((tickValue) => {
              const topPct = ((PADDING.top + plotHeight - (tickValue / paddedMax) * plotHeight) / CHART_HEIGHT) * 100;
              return (
                <div
                  key={`ylabel-${tickValue}`}
                  className="absolute right-0 text-[10px] tabular-nums text-muted-foreground/50 -translate-y-1/2"
                  style={{ top: `${topPct}%` }}
                >
                  {tickValue}
                </div>
              );
            })}
          </div>

          <svg
            ref={svgRef}
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="w-full"
            style={{ height: RENDER_HEIGHT }}
            preserveAspectRatio="none"
            role="img"
            aria-label="Membership growth trend"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoveredIndex(null)}
          >
            <defs>
              <clipPath id="memberGrowthClip">
                <rect x={PADDING.left} y={PADDING.top - 6} width={plotWidth + PADDING.right} height={plotHeight + 9} />
              </clipPath>
              <linearGradient id="memberGrowthFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.10" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Horizontal grid lines */}
            {ticks.map((tickValue) => {
              const y = PADDING.top + plotHeight - (tickValue / paddedMax) * plotHeight;
              return (
                <line
                  key={`tick-${tickValue}`}
                  x1={PADDING.left}
                  y1={y}
                  x2={CHART_WIDTH - PADDING.right}
                  y2={y}
                  stroke="hsl(var(--border))"
                  strokeDasharray="4 5"
                  strokeOpacity={0.5}
                />
              );
            })}

            {/* Soft area fill + smooth lines - clipped to prevent bezier overshoot */}
            <g clipPath="url(#memberGrowthClip)">
              <path d={cumulativeFill} fill="url(#memberGrowthFill)" stroke="none" />
              <path d={cumulativePath} fill="none" stroke={cumulativeColor} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
              <path d={activePath} fill="none" stroke={activeColor} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
            </g>

            {/* Hover crosshair */}
            {hoveredPoint && (
              <line
                x1={hoveredPoint.x}
                y1={PADDING.top}
                x2={hoveredPoint.x}
                y2={PADDING.top + plotHeight}
                stroke="hsl(var(--accent))"
                strokeDasharray="5 5"
                opacity={0.8}
              />
            )}

            {/* Hover dots */}
            {hoveredPoint && (
              <>
                <circle cx={hoveredPoint.x} cy={hoveredPoint.cumulativeY} r={4.5} fill={cumulativeColor} stroke="#161616" strokeWidth="2" />
                <circle cx={hoveredPoint.x} cy={hoveredPoint.activeY} r={4.5} fill={activeColor} stroke="#161616" strokeWidth="2" />
              </>
            )}
          </svg>

          {/* X-axis labels - absolutely positioned at each point's x so they line up
              with the data points and the hover crosshair. */}
          <div className="relative mt-1.5 h-4 text-[10px] text-muted-foreground/50">
            {points.map((point) =>
              isLabeledIndex(point.index) ? (
                <div
                  key={point.period}
                  className={cn(
                    "absolute -translate-x-1/2 leading-snug whitespace-nowrap",
                    point.index === hoveredIndex && "text-accent font-semibold",
                  )}
                  style={{ left: `${(point.x / CHART_WIDTH) * 100}%` }}
                  title={point.period}
                >
                  {point.period}
                </div>
              ) : null,
            )}
          </div>

          {/* Hover tooltip - follows the hovered point */}
          {hoveredPoint && (
            <div className="absolute z-10 rounded-lg border border-border/70 bg-background/90 backdrop-blur px-3 py-2 text-xs shadow-lg pointer-events-none whitespace-nowrap" style={tooltipStyle}>
              <div className="text-muted-foreground mb-1">{hoveredPoint.period}</div>
              <div className="flex items-center gap-2 whitespace-nowrap">
                <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: cumulativeColor }} />
                <span>Cumulative: {hoveredPoint.cumulativeAllTime.toLocaleString("id-ID")}</span>
              </div>
              <div className="flex items-center gap-2 mt-1 whitespace-nowrap">
                <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: activeColor }} />
                <span>Active: {hoveredPoint.activeMembers.toLocaleString("id-ID")}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
