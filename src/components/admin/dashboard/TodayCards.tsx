import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { ArrowRight, Calendar, CreditCard, TrendingUp, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { getPlanColor } from "@/lib/planColors";
import { buildSmoothPath, buildFillPath } from "@/lib/chartPath";
import { todayJakartaYmd, formatIDR, addDays, formatYmd, parseYmd } from "@/lib/format";
import { loadFailed } from "@/lib/recoveryHelp";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { DASHBOARD_CARD_CLS, NumberCard } from "@/components/admin/dashboard/NumberCard";
import { dashboardCardLabel, dashboardCardWidth, isDrawnAsToday, type DashboardLayoutEntry, type RebuiltCardId } from "@/lib/dashboardLayout";
import {
  bookingTrendQuery,
  busiestScheduleId,
  membersCountQuery,
  membershipsNowQuery,
  monthlyBookingsQuery,
  revenueByPlanQuery,
  todayBookingsQuery,
  type MembersCount,
  type MembershipsNow,
  type TodayBooking,
  type WeeklyPoint,
} from "@/components/admin/dashboard/todayCardsData";

/**
 * **Today's six cards**: the four number cards, Booking trend and Memberships & revenue are built
 * cards in the layout, and until someone changes one with the Add card menu it is drawn here with its
 * own look, numbers and links. Each reads only its own data (`todayCardsData.ts`); the page starts
 * those reads with its own (`TODAY_CARD_QUERIES`) so the first paint is the whole dashboard at once.
 */

const CARD_CLS = DASHBOARD_CARD_CLS;

// SVG color constants (CSS vars can't be used inside <svg> attributes)
const ACCENT_SVG = "#8cb097";  // hsl(138 18% 62%) - sage/accent, for SVG strokes

function useInView(ref: { current: Element | null }, threshold = 0.2): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setInView(true); obs.disconnect(); } },
      { threshold }
    );
    obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);
  return inView;
}

// Chart: Booking Trend Line
const CW = 800, CH = 150;
const CP = { top: 8, right: 8, bottom: 8, left: 8 };

// Y-axis tick generator - integer steps, 2-tick headroom above actual max
function getNiceTicks(maxVal: number): number[] {
  const intMax = Math.ceil(maxVal);
  let step = 1;
  if (intMax > 20)  step = 5;
  if (intMax > 50)  step = 10;
  if (intMax > 100) step = 20;
  const ceiling = intMax + step * 2;
  const ticks: number[] = [];
  for (let v = 0; v <= ceiling; v += step) ticks.push(v);
  return ticks;
}

const WHITE_SVG = "#ffffff";

function BookingTrendChart({ data }: { data: WeeklyPoint[] }) {
  const svgRef        = useRef<SVGSVGElement | null>(null);
  const areaRef       = useRef<HTMLDivElement | null>(null);
  const containerRef  = useRef<HTMLDivElement>(null);
  const [hoveredIndex,  setHoveredIndex]  = useState<number | null>(null);
  const [hoveredLegend, setHoveredLegend] = useState<"total" | "attended" | null>(null);
  const inView = useInView(containerRef);

  if (data.length === 0) {
    return (
      <div className="h-[120px] flex items-center justify-center text-sm text-muted-foreground">
        No data
      </div>
    );
  }

  const plotW = CW - CP.left - CP.right;
  const plotH = CH - CP.top - CP.bottom;
  const maxVal = Math.max(0, ...data.map((d) => d.total));
  const ticks  = getNiceTicks(maxVal);
  const padMax = ticks[ticks.length - 1];

  const toX = (i: number) =>
    CP.left + (data.length > 1 ? (i / (data.length - 1)) * plotW : plotW / 2);
  const toY = (v: number) =>
    Math.max(CP.top, Math.min(CP.top + plotH, CP.top + plotH - (v / padMax) * plotH));
  const bottomY = CP.top + plotH;

  const totalPts    = data.map((d, i) => ({ x: toX(i), y: toY(d.total) }));
  const attendedPts = data.map((d, i) => ({ x: toX(i), y: toY(d.attended) }));
  const allZero  = maxVal === 0;
  const flatLine = `M ${toX(0).toFixed(1)} ${bottomY.toFixed(1)} L ${toX(data.length - 1).toFixed(1)} ${bottomY.toFixed(1)}`;
  const totalPath    = allZero ? flatLine : buildSmoothPath(totalPts, bottomY);
  const attendedPath = allZero ? flatLine : buildSmoothPath(attendedPts, bottomY);
  const totalFill    = allZero ? "" : buildFillPath(totalPts, bottomY, true);
  const attendedFill = allZero ? "" : buildFillPath(attendedPts, bottomY, true);

  const svgDisplayH = 120;
  const yPadTop = Math.round((CP.top / CH) * svgDisplayH);
  const yPadBot = Math.round(((CH - CP.top - plotH) / CH) * svgDisplayH);

  const hoveredPt = hoveredIndex != null ? {
    x:         totalPts[hoveredIndex].x,
    totalY:    totalPts[hoveredIndex].y,
    attendedY: attendedPts[hoveredIndex].y,
    point:     data[hoveredIndex],
  } : null;

  const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current || data.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * CW;
    let nearest = 0, minDist = Infinity;
    totalPts.forEach((pt, i) => {
      const dist = Math.abs(pt.x - svgX);
      if (dist < minDist) { minDist = dist; nearest = i; }
    });
    setHoveredIndex(nearest);
  };

  const tooltipStyle = (() => {
    if (hoveredPt === null || !areaRef.current) return {};
    const cw = areaRef.current.clientWidth;
    const px = (hoveredPt.x / CW) * cw;
    const flipLeft = px > cw * 0.6;
    return {
      top: "4px",
      ...(flipLeft ? { right: `${cw - px + 8}px` } : { left: `${px + 8}px` }),
    };
  })();

  const totalOp    = hoveredLegend === "attended" ? 0.12 : 1;
  const attendedOp = hoveredLegend === "total"    ? 0.12 : 1;

  return (
    <div ref={containerRef}>
      {/* Legend - hover to isolate a series */}
      <div className="flex items-center gap-4 text-xs mb-3 text-muted-foreground">
        <span
          className="flex items-center gap-1.5 cursor-pointer select-none transition-opacity duration-150"
          style={{ opacity: hoveredLegend === "attended" ? 0.35 : 1 }}
          onMouseEnter={() => setHoveredLegend("total")}
          onMouseLeave={() => setHoveredLegend(null)}
        >
          <span className="w-3 h-1.5 rounded-sm inline-block bg-accent" />
          Total bookings
        </span>
        <span
          className="flex items-center gap-1.5 cursor-pointer select-none transition-opacity duration-150"
          style={{ opacity: hoveredLegend === "total" ? 0.35 : 1 }}
          onMouseEnter={() => setHoveredLegend("attended")}
          onMouseLeave={() => setHoveredLegend(null)}
        >
          <span
            className="shrink-0"
            style={{ display: "inline-block", width: 16, height: 0, borderTop: `2px dashed ${WHITE_SVG}` }}
          />
          Attended
        </span>
      </div>

      <div className="flex gap-2">
        {/* Y-axis labels in HTML - not inside SVG, so they don't distort */}
        <div
          className="flex flex-col justify-between text-right text-[10px] shrink-0 w-6 text-muted-foreground"
          style={{ height: svgDisplayH, paddingTop: yPadTop, paddingBottom: yPadBot }}
        >
          {[...ticks].reverse().map((t) => <span key={t}>{t}</span>)}
        </div>

        <div ref={areaRef} className="flex-1 min-w-0 relative">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CW} ${CH}`}
            className="w-full h-[120px]"
            preserveAspectRatio="none"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoveredIndex(null)}
          >
            <defs>
              <clipPath id="chartClip">
                <rect x={CP.left} y={CP.top - 6} width={plotW + CP.right} height={plotH + 9} />
              </clipPath>
            </defs>
            {/* Grid lines - outside clip so they span full width */}
            {ticks.map((t) => (
              <line
                key={t}
                x1={CP.left} y1={toY(t)} x2={CW - CP.right} y2={toY(t)}
                stroke="hsl(var(--border))"
                strokeWidth="1"
              />
            ))}
            {/* Fills and lines clipped to chart area - prevents bezier overshoot */}
            <g
              clipPath="url(#chartClip)"
              style={{
                transform: inView ? "scaleY(1)" : "scaleY(0)",
                transformBox: "fill-box",
                transformOrigin: "center bottom",
                transition: "transform 0.8s cubic-bezier(0, 0, 0.2, 1)",
              }}
            >
              <path d={totalFill}    fill={ACCENT_SVG} fillOpacity={0.12} stroke="none" style={{ opacity: totalOp,    transition: "opacity 0.2s" }} />
              <path d={attendedFill} fill={WHITE_SVG}  fillOpacity={0.06} stroke="none" style={{ opacity: attendedOp, transition: "opacity 0.2s" }} />
              <path d={totalPath}    fill="none" stroke={ACCENT_SVG} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" style={{ opacity: totalOp,    transition: "opacity 0.2s" }} />
              <path d={attendedPath} fill="none" stroke={WHITE_SVG}  strokeWidth="2"   strokeLinejoin="round" strokeLinecap="round" strokeDasharray="6 4"         style={{ opacity: attendedOp, transition: "opacity 0.2s" }} />
            </g>
            {/* Hover crosshair */}
            {hoveredPt && (
              <line
                x1={hoveredPt.x} y1={CP.top}
                x2={hoveredPt.x} y2={bottomY}
                stroke="hsl(var(--accent))"
                strokeDasharray="4 4"
                opacity={0.8}
              />
            )}
            {/* Permanent dots - outside clip so they aren't half-clipped at the baseline */}
            {data.map((pt, i) => (
              <g key={i} style={{ opacity: inView ? 1 : 0, transition: `opacity 0.3s ease ${0.5 + i * 0.06}s` }}>
                <circle cx={toX(i)} cy={toY(pt.total)}    r={3.5} fill={ACCENT_SVG} stroke="hsl(var(--background))" strokeWidth="1.5" style={{ opacity: totalOp,    transition: "opacity 0.2s" }} />
                <circle cx={toX(i)} cy={toY(pt.attended)} r={2.5} fill={WHITE_SVG}  stroke="hsl(var(--background))" strokeWidth="1.5" style={{ opacity: attendedOp, transition: "opacity 0.2s" }} />
              </g>
            ))}
            {/* Hover dots - larger, rendered on top of permanent dots */}
            {hoveredPt && (
              <>
                <circle cx={hoveredPt.x} cy={hoveredPt.totalY}    r={5}   fill={ACCENT_SVG} stroke="hsl(var(--background))" strokeWidth="2" style={{ opacity: totalOp }} />
                <circle cx={hoveredPt.x} cy={hoveredPt.attendedY} r={4.5} fill={WHITE_SVG}  stroke="hsl(var(--background))" strokeWidth="2" style={{ opacity: attendedOp }} />
              </>
            )}
          </svg>
          {/* X-axis labels - absolutely positioned to match dot x-coordinates */}
          <div className="relative mt-1 h-[14px] text-[10px] text-muted-foreground">
            {data.map((pt, i) => {
              const isFirst = i === 0;
              const isLast  = i === data.length - 1;
              const pct     = `${(toX(i) / CW) * 100}%`;
              return (
                <span
                  key={pt.date}
                  className={cn(
                    "absolute whitespace-nowrap",
                    i === hoveredIndex && "text-accent font-semibold",
                  )}
                  style={{
                    left:      isLast  ? undefined : pct,
                    right:     isLast  ? "0%"      : undefined,
                    transform: isFirst || isLast ? undefined : "translateX(-50%)",
                  }}
                >
                  {pt.label}
                </span>
              );
            })}
          </div>

          {/* Hover tooltip */}
          {hoveredPt && (
            <div
              className="absolute z-10 rounded-md border border-border/70 bg-background/90 backdrop-blur px-3 py-2 text-xs shadow-lg pointer-events-none"
              style={tooltipStyle}
            >
              <div className="text-muted-foreground mb-1 font-medium">
                {hoveredPt.point.label} · {hoveredPt.point.date}
              </div>
              <div className="flex items-center gap-2" style={{ opacity: totalOp, transition: "opacity 0.2s" }}>
                <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: ACCENT_SVG }} />
                <span>Total: <strong>{hoveredPt.point.total}</strong></span>
              </div>
              <div className="flex items-center gap-2 mt-1" style={{ opacity: attendedOp, transition: "opacity 0.2s" }}>
                <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: WHITE_SVG }} />
                <span>Attended: <strong>{hoveredPt.point.attended}</strong></span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Chart: Membership Donut
function MembershipDonut({
  data,
  selectedPlan,
  onSelectPlan,
}: {
  data: { label: string; count: number }[];
  selectedPlan: string | null;
  onSelectPlan: (plan: string | null) => void;
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inView = useInView(containerRef);
  const total = data.reduce((s, d) => s + d.count, 0);

  if (total === 0) {
    return (
      <div className="text-center py-6 text-sm text-muted-foreground">
        No active memberships
      </div>
    );
  }

  const r = 38;
  const circumference = 2 * Math.PI * r;
  let cumulative = 0;

  const sorted = [...data].sort((a, b) => b.count - a.count);
  const segments = sorted.map((d, i) => {
    const proportion = d.count / total;
    const seg = {
      label: d.label,
      count: d.count,
      proportion,
      color: getPlanColor(d.label, i),
      dashLength: (proportion * circumference).toFixed(2),
      dashOffset: (-(cumulative * circumference)).toFixed(2),
    };
    cumulative += proportion;
    return seg;
  });

  const activeIdx = hoveredIndex ?? (selectedPlan !== null ? segments.findIndex(s => s.label === selectedPlan) : -1);
  const activeSeg = activeIdx >= 0 ? segments[activeIdx] : null;

  function segOpacity(i: number) {
    if (hoveredIndex !== null) return hoveredIndex === i ? 1 : 0.2;
    if (selectedPlan !== null) return segments[i].label === selectedPlan ? 1 : 0.2;
    return 1;
  }

  return (
    // A 176px donut beside the legend left the plan names ~130px on a phone, so the
    // two stack until `sm`. From 1440px the card puts this beside the revenue bars
    // (MembershipRevenueCard), which leaves the same ~300px, so they stack again until 1600px (~400px).
    <div ref={containerRef} className="flex flex-col sm:flex-row min-[1440px]:flex-col min-[1600px]:flex-row items-center gap-4 sm:gap-5 min-[1440px]:gap-4 min-[1600px]:gap-5">
      <div className="relative shrink-0 w-[150px] h-[150px] sm:w-[176px] sm:h-[176px]">
        <svg viewBox="0 0 100 100" className={cn("w-full h-full", segments.length === 2 ? "rotate-180" : "-rotate-90")}>
          <circle cx={50} cy={50} r={r} fill="none" stroke="#252525" strokeWidth="13" />
          {segments.map((seg, i) => (
            <circle
              key={i}
              cx={50} cy={50} r={r} fill="none"
              stroke={seg.color}
              strokeWidth={hoveredIndex === i ? 15 : 13}
              strokeDasharray={inView ? `${seg.dashLength} ${circumference.toFixed(2)}` : `0 ${circumference.toFixed(2)}`}
              strokeDashoffset={seg.dashOffset}
              style={{
                opacity: segOpacity(i),
                transition: `stroke-dasharray 0.8s ease-out ${i * 100}ms, opacity 0.15s, stroke-width 0.15s`,
                cursor: "pointer",
                pointerEvents: "visibleStroke",
              }}
              onMouseEnter={() => setHoveredIndex(i)}
              onMouseLeave={() => setHoveredIndex(null)}
              onClick={() => onSelectPlan(selectedPlan === seg.label ? null : seg.label)}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-2">
          {activeSeg ? (
            <>
              <span className="text-2xl font-display font-black leading-none tabular-nums tracking-[-0.015em]">{activeSeg.count}</span>
              <span className="text-[9px] leading-tight mt-1 text-muted-foreground w-[72px] truncate">{activeSeg.label}</span>
              <span className="text-[9px] text-muted-foreground mt-0.5">{(activeSeg.proportion * 100).toFixed(0)}%</span>
            </>
          ) : (
            <>
              <span className="text-3xl font-display font-black leading-none tabular-nums tracking-[-0.015em]">{total}</span>
              <span className="text-[11px] leading-tight text-center mt-1 text-muted-foreground">
                Active<br />members
              </span>
            </>
          )}
        </div>
      </div>

      <div data-help="dashboard-plan-legend" className="space-y-2 text-xs w-full sm:flex-1 min-[1440px]:flex-none min-[1440px]:max-w-[260px] min-[1600px]:flex-1 min-[1600px]:max-w-none min-w-0">
        {segments.map((seg, i) => {
          const isDimmed = (hoveredIndex !== null && hoveredIndex !== i) ||
                           (selectedPlan !== null && selectedPlan !== seg.label);
          return (
            <div
              key={i}
              data-help="dashboard-plan-item"
              data-help-current={selectedPlan === seg.label ? "" : undefined}
              className="flex items-center gap-2 cursor-pointer rounded px-1 -mx-1 py-0.5 hover:bg-white/5 transition-colors"
              style={{ opacity: isDimmed ? 0.3 : 1, transition: "opacity 0.15s" }}
              onMouseEnter={() => setHoveredIndex(i)}
              onMouseLeave={() => setHoveredIndex(null)}
              onClick={() => onSelectPlan(selectedPlan === seg.label ? null : seg.label)}
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
              <span className="truncate text-muted-foreground">{seg.label}</span>
              <span className="ml-auto font-semibold pl-2">{seg.count}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Chart: Revenue Bars
function RevenueBars({ data, selectedPlan }: { data: { plan: string; total: number }[]; selectedPlan: string | null }) {
  if (data.length === 0) {
    return <p className="text-sm text-center py-4 text-muted-foreground">No revenue this month</p>;
  }
  const sorted = [...data].sort((a, b) => b.total - a.total);
  const maxTotal = Math.max(1, sorted[0].total);

  return (
    <div className="space-y-2.5">
      {sorted.map((d, i) => {
        const isDimmed = selectedPlan !== null && d.plan !== selectedPlan;
        return (
          <div
            key={i}
            className="flex items-center gap-3"
            style={{ opacity: isDimmed ? 0.25 : 1, transition: "opacity 0.15s" }}
          >
            <span className="text-xs text-muted-foreground w-[38%] shrink-0 truncate">{d.plan}</span>
            <div className="flex-1 bg-muted rounded-full h-2 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${(d.total / maxTotal) * 100}%`,
                  backgroundColor: getPlanColor(d.plan, i),
                }}
              />
            </div>
            {/* min-w, not w: in the dashboard's half-width slot 26% is narrower than "Rp 4.560.000" */}
            <span className="text-xs shrink-0 text-right min-w-[26%] whitespace-nowrap tabular-nums">{formatIDR(d.total)}</span>
          </div>
        );
      })}
    </div>
  );
}

// Memberships & Revenue Card
function MembershipRevenueCard({
  membershipSplit,
  revenueByPlan,
  totalRevenue,
}: {
  membershipSplit: { label: string; count: number }[];
  revenueByPlan: { plan: string; total: number }[];
  totalRevenue: number;
}) {
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  return (
    // Sits last in the dashboard's left column and stretches to meet the right
    // column's bottom edge, so its body is centred in whatever height it gets.
    // From 1440px the column (~680px) is wide enough to put the donut and the revenue bars
    // side by side; below that they stack.
    <div data-help="dashboard-memberships" className={cn(CARD_CLS, "p-4 flex-1 flex flex-col")}>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">MEMBERSHIPS & REVENUE</h2>
        <span className="text-sm font-semibold">{formatIDR(totalRevenue)}</span>
      </div>
      <div className="flex-1 flex flex-col justify-center">
        <div className="grid grid-cols-1 min-[1440px]:grid-cols-2 min-[1440px]:items-center">
          <div className="min-w-0 min-[1440px]:pr-5">
            <MembershipDonut
              data={membershipSplit}
              selectedPlan={selectedPlan}
              onSelectPlan={setSelectedPlan}
            />
          </div>
          <div
            data-help="dashboard-revenue"
            className="min-w-0 mt-4 pt-4 border-t border-accent/10 min-[1440px]:mt-0 min-[1440px]:pt-0 min-[1440px]:border-t-0 min-[1440px]:pl-5 min-[1440px]:border-l min-[1440px]:self-stretch min-[1440px]:flex min-[1440px]:flex-col min-[1440px]:justify-center"
          >
            <div className="flex items-baseline gap-2 mb-3">
              <p className="text-[10px] font-semibold text-muted-foreground tracking-wider">REVENUE BY PLAN</p>
              <span className="text-[10px] text-muted-foreground/60">· this month</span>
            </div>
            <RevenueBars data={revenueByPlan} selectedPlan={selectedPlan} />
          </div>
        </div>
      </div>
    </div>
  );
}

// The six cards
/** The reads each of today's six cards draws from, for the page to start before the cards mount. */
export const TODAY_CARD_QUERIES = {
  "kpi-members": [membersCountQuery],
  "kpi-today-bookings": [todayBookingsQuery],
  "kpi-monthly-bookings": [monthlyBookingsQuery, bookingTrendQuery],
  "kpi-active-memberships": [membershipsNowQuery],
  "booking-trend": [bookingTrendQuery],
  "memberships-revenue": [membershipsNowQuery, revenueByPlanQuery],
} satisfies Record<RebuiltCardId, readonly TodayCardRead[]>;

type TodayCardRead = { queryKey: readonly unknown[]; queryFn: () => Promise<unknown>; staleTime: number };

/** A read as `useQueries` options (its key copied, so the readonly key type fits). */
const readOptions = (read: TodayCardRead) => ({ ...read, queryKey: [...read.queryKey] });

/** The reads of the cards in `entries` still drawn as today's, each once (two cards may share one). */
export function todayCardReadsFor(entries: readonly DashboardLayoutEntry[]) {
  const reads = new Map<string, TodayCardRead>();
  for (const entry of entries) {
    if (!isDrawnAsToday(entry)) continue;
    for (const read of TODAY_CARD_QUERIES[entry.id] as readonly TodayCardRead[]) reads.set(JSON.stringify(read.queryKey), read);
  }
  return [...reads.values()].map(readOptions);
}

/** One of today's six cards, drawn as today's, from its own data. */
export function TodayCard({ id }: { id: RebuiltCardId }) {
  const queries = useQueries({ queries: (TODAY_CARD_QUERIES[id] as readonly TodayCardRead[]).map(readOptions) });
  if (loadFailed(...queries)) {
    return (
      <div className={cn(CARD_CLS, "p-3")}>
        <AdminLoadFailed title={`Couldn't load ${dashboardCardLabel(id)}`} queries={queries} />
      </div>
    );
  }
  // A card shown after the page's first paint (Edit dashboard, a hidden card shown again) loads in its place.
  if (queries.some((q) => q.isPending)) {
    return (
      <div className={cn(CARD_CLS, "flex flex-col gap-2 p-4")} aria-busy="true">
        <div className={cn("animate-pulse rounded-lg bg-muted", dashboardCardWidth(id) === "quarter" ? "h-[136px] sm:h-[164px]" : "h-60")} />
        <AdminSlowLine />
      </div>
    );
  }
  const [first, second] = queries.map((q) => q.data);
  switch (id) {
    case "kpi-members": {
      const d = first as MembersCount;
      return (
        <NumberCard
          label="Total Members" to="/admin/members" hint="Open the member list" value={d.memberCount}
          sub="Registered members" Icon={Users} chip={{ text: `+${d.newMembersThisMonth} this month`, kind: "up" }}
        />
      );
    }
    case "kpi-today-bookings": {
      const bookings = first as TodayBooking[];
      const today = todayJakartaYmd();
      const busiest = busiestScheduleId(bookings);
      return (
        <NumberCard
          label="Today's Bookings"
          to={busiest ? `/admin/bookings?date=${today}&schedule_id=${busiest}&view=by_class` : `/admin/bookings?date=${today}&view=by_class`}
          hint="Open today's busiest class in Bookings" value={bookings.length} sub={today} Icon={Calendar}
          chip={{ text: `${bookings.length} bookings today`, kind: "neutral" }}
        />
      );
    }
    case "kpi-monthly-bookings": {
      const weekTotal = (second as WeeklyPoint[]).reduce((s, w) => s + w.total, 0);
      return (
        <NumberCard
          label="Monthly Bookings" to="/admin/bookings?view=full_list&preset=this_month" hint="Open this month's bookings"
          value={first as number} sub={`Since ${todayJakartaYmd().slice(0, 7)}-01`} Icon={TrendingUp}
          chip={{ text: `${weekTotal} this week`, kind: "up" }}
        />
      );
    }
    case "kpi-active-memberships": {
      const d = first as MembershipsNow;
      return (
        <NumberCard
          label="Active Memberships" to="/admin/members?membership=active" hint="Open members with an active membership"
          value={d.activeMembershipCount} sub="Currently active" Icon={CreditCard}
          chip={{ text: `${d.expiringCount} expiring soon`, kind: d.expiringCount > 0 ? "warn" : "neutral" }}
        />
      );
    }
    case "booking-trend":
      return <BookingTrendCard weeklyBookings={first as WeeklyPoint[]} />;
    case "memberships-revenue": {
      const revenueByPlan = second as { plan: string; total: number }[];
      return (
        <MembershipRevenueCard
          membershipSplit={(first as MembershipsNow).membershipSplit}
          revenueByPlan={revenueByPlan}
          totalRevenue={revenueByPlan.reduce((s, r) => s + r.total, 0)}
        />
      );
    }
  }
}

function BookingTrendCard({ weeklyBookings }: { weeklyBookings: WeeklyPoint[] }) {
  const navigate = useNavigate();
  const weekTotal = weeklyBookings.reduce((s, w) => s + w.total, 0);
  const weekAttended = weeklyBookings.reduce((s, w) => s + w.attended, 0);
  const attendanceRate = weekTotal > 0 ? Math.round((weekAttended / weekTotal) * 100) : 0;
  const avgPerDay = weekTotal > 0 ? (weekTotal / 7).toFixed(1) : "0";
  return (
    <div data-help="dashboard-trend" className={cn(CARD_CLS, "p-4")}>
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-sm sm:text-base font-black tracking-wide text-accent">BOOKING TREND</h2>
        <Tooltip delayDuration={300}>
          <TooltipTrigger asChild>
            <Button size="sm" variant="ghost"
              data-help="dashboard-trend-report"
              className="text-xs text-muted-foreground hover:text-accent hover:bg-transparent transition-colors"
              onClick={() => {
                const t = todayJakartaYmd();
                const from = formatYmd(addDays(parseYmd(t), -6));
                navigate(`/admin/bookings?view=full_list&preset=custom&from=${from}&to=${t}`);
              }}>
              Full report <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Open booking report page</TooltipContent>
        </Tooltip>
      </div>
      <p className="text-xs mb-3 text-muted-foreground">Last 7 days</p>
      <div className="flex flex-wrap gap-2 mb-3">
        {[
          { v: weekTotal,            label: "bookings this week" },
          { v: `${attendanceRate}%`, label: "attendance rate" },
          { v: avgPerDay,            label: "avg/day" },
        ].map((pill) => (
          <span key={pill.label} className="text-xs">
            <strong>{pill.v}</strong>{" "}
            <span className="text-muted-foreground">{pill.label}</span>
          </span>
        ))}
      </div>
      <BookingTrendChart data={weeklyBookings} />
    </div>
  );
}
