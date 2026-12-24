import { useRef, useState, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import ReportSegmentToggle from "../members/ReportSegmentToggle";
import type { RevenueTrendPoint, PackageRevenuePoint } from "./revenueReportSelectors";

export type ChartGranularity = "daily" | "weekly" | "monthly";

const BAR_COLOR = "hsl(138, 18%, 62%)";

const GRANULARITY_LABELS: Record<ChartGranularity, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

type RevenueChartsPanelProps = {
  chartView: string;
  chartViewOptions?: ChartGranularity[];
  onChartViewChange?: (view: ChartGranularity) => void;
  /** Period revenue grouped by the selected granularity. */
  trendData: RevenueTrendPoint[];
  /** Revenue per package - sorted desc, zero-value rows already excluded by the selector. */
  packageRevenueData: PackageRevenuePoint[];
  packageTotal: number;
  colors: string[];
  formatIDR: (amount: number) => string;
  onPackageClick?: (pkg: PackageRevenuePoint) => void;
  activePackageId?: string;
};

export default function RevenueChartsPanel({
  chartView,
  chartViewOptions,
  onChartViewChange,
  trendData,
  packageRevenueData,
  packageTotal,
  colors,
  formatIDR,
  onPackageClick,
  activePackageId,
}: RevenueChartsPanelProps) {
  const maxRevenue = Math.max(1, ...trendData.map((item) => item.revenue));
  const showToggle = Boolean(chartViewOptions && chartViewOptions.length > 1 && onChartViewChange);
  const packageClickable = Boolean(onPackageClick);

  const trendWrapRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<{ index: number; x: number; flipLeft: boolean } | null>(null);

  const handleBarEnter = (index: number) => (event: MouseEvent<HTMLDivElement>) => {
    const wrap = trendWrapRef.current;
    if (!wrap) {
      setHovered({ index, x: 0, flipLeft: false });
      return;
    }
    const barRect = event.currentTarget.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    const x = barRect.left + barRect.width / 2 - wrapRect.left;
    setHovered({ index, x, flipLeft: x > wrapRect.width * 0.55 });
  };

  const hoveredPoint = hovered ? trendData[hovered.index] : null;

  const slices = packageRevenueData
    .filter((item) => item.value > 0)
    .reduce<{ color: string; end: number }[]>((acc, item, index) => {
      const previous = acc.length > 0 ? acc[acc.length - 1].end : 0;
      const end = previous + (item.value / Math.max(1, packageTotal)) * 100;
      acc.push({ color: colors[index % colors.length], end });
      return acc;
    }, []);

  const donutBackground = slices.length
    ? `conic-gradient(${slices.map((slice) => `${slice.color} 0 ${slice.end.toFixed(2)}%`).join(",")})`
    : "conic-gradient(hsl(var(--muted)) 0 100%)";

  return (
    <>
      <div data-help="reports-revenue-trend" className="bg-card rounded-xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 pt-5 pb-3 flex-wrap">
          <h2 className="text-base font-black tracking-wide text-foreground">REVENUE OVER TIME</h2>
          <div className="flex items-center gap-4">
            <span className="hidden sm:inline text-[10px] font-bold tracking-[0.18em] uppercase text-muted-foreground/45 whitespace-nowrap">
              Period Revenue
            </span>
            {showToggle && (
              <ReportSegmentToggle
                data-help="reports-revenue-granularity"
                value={chartView as ChartGranularity}
                options={chartViewOptions!.map((opt) => ({ value: opt, label: GRANULARITY_LABELS[opt] }))}
                onChange={(value) => onChartViewChange!(value)}
              />
            )}
          </div>
        </div>
        {trendData.length > 0 ? (
          <div ref={trendWrapRef} className="relative mx-5 mb-5">
            <div
              className="h-[320px] rounded-xl bg-white/[0.02] p-4 overflow-x-auto"
              onMouseLeave={() => setHovered(null)}
            >
            <div
              className="grid gap-2 h-[280px] min-w-0"
              style={{ gridTemplateColumns: `repeat(${Math.max(trendData.length, 1)}, minmax(56px, 1fr))` }}
            >
              {trendData.map((item, index) => {
                const heightPct = Math.max(2, (item.revenue / maxRevenue) * 100);
                const isActive = hovered?.index === index;
                const isDimmed = hovered != null && !isActive;
                return (
                  <div
                    key={item.name}
                    className="h-full flex flex-col cursor-default"
                    onMouseEnter={handleBarEnter(index)}
                  >
                    <div className="flex-1 flex flex-col justify-end items-center gap-1 pb-1">
                      <span className={cn("text-[10px] transition-colors", isActive ? "text-foreground font-semibold" : "text-muted-foreground")}>
                        {(item.revenue / 1_000_000).toFixed(1)}M
                      </span>
                      <div
                        className={cn("w-full rounded-t-md transition-opacity", isDimmed && "opacity-40")}
                        style={{ height: `${heightPct}%`, backgroundColor: BAR_COLOR }}
                      />
                    </div>
                    <div className={cn("h-8 text-[10px] text-center leading-snug break-words px-0.5 flex items-start justify-center pt-1 transition-colors", isActive ? "text-accent font-semibold" : "text-muted-foreground")}>
                      {item.name}
                    </div>
                  </div>
                );
              })}
            </div>
            </div>

            {hovered && hoveredPoint && (
              <div
                className="absolute top-1 z-10 rounded-lg border border-border/70 bg-background/90 backdrop-blur px-3 py-2 text-xs shadow-lg pointer-events-none whitespace-nowrap"
                style={hovered.flipLeft ? { right: `calc(100% - ${hovered.x}px)` } : { left: `${hovered.x}px` }}
              >
                <div className="text-muted-foreground mb-1">{hoveredPoint.name}</div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: BAR_COLOR }} />
                  <span className="font-semibold text-foreground">{formatIDR(hoveredPoint.revenue)}</span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="mx-5 mb-5 h-[220px] rounded-xl bg-white/[0.02] flex items-center justify-center text-sm text-muted-foreground">
            No revenue data for the selected period.
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div data-help="reports-revenue-packages" className="bg-card rounded-xl overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 pt-5 pb-3 flex-wrap">
            <h2 className="text-base font-black tracking-wide text-foreground">REVENUE BY PACKAGE</h2>
            <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-muted-foreground/45 whitespace-nowrap">
              {formatIDR(packageTotal)}
            </span>
          </div>
          {packageRevenueData.length > 0 ? (
            <div className="px-5 pb-5 space-y-4">
              {packageRevenueData.map((item, i) => {
                const pct = packageTotal > 0 ? ((item.value / packageTotal) * 100).toFixed(1) : "0";
                const Row = packageClickable ? "button" : "div";
                return (
                  <Row
                    key={item.id}
                    type={packageClickable ? "button" : undefined}
                    onClick={packageClickable ? () => onPackageClick!(item) : undefined}
                    className={cn(
                      "block w-full text-left",
                      packageClickable && "-mx-1 rounded-lg px-1 py-0.5 transition-colors hover:bg-white/[0.03]",
                      activePackageId === item.id && "bg-accent/5",
                    )}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-semibold text-sm">{item.name}</span>
                      <div className="flex items-center gap-3 text-right">
                        <span className="text-xs text-muted-foreground whitespace-nowrap">
                          {item.count.toLocaleString("id-ID")} txn · {formatIDR(item.avgTicket)} avg
                        </span>
                        <span className="font-black text-accent text-sm">{formatIDR(item.value)}</span>
                        <span className="text-xs text-muted-foreground">({pct}%)</span>
                      </div>
                    </div>
                    <div className="w-full h-2 bg-white/[0.06] rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: colors[i % colors.length] }} />
                    </div>
                  </Row>
                );
              })}
            </div>
          ) : (
            <div className="mx-5 mb-5 h-[160px] rounded-xl bg-white/[0.02] flex items-center justify-center text-sm text-muted-foreground">
              No package revenue data for the selected period.
            </div>
          )}
        </div>

        <div className="bg-card rounded-xl overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 pt-5 pb-3 flex-wrap">
            <h2 className="text-base font-black tracking-wide text-foreground">PACKAGE DISTRIBUTION</h2>
            <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-muted-foreground/45 whitespace-nowrap">
              Share
            </span>
          </div>
          {packageRevenueData.length > 0 ? (
            <div className="px-5 pb-5 space-y-4">
              <div className="h-[250px] flex items-center justify-center rounded-xl bg-white/[0.02]">
                <div className="w-[190px] h-[190px] rounded-full relative" style={{ background: donutBackground }} role="img" aria-label="Revenue by package distribution">
                  <div className="absolute inset-[30px] rounded-full bg-card border border-white/[0.06]" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {packageRevenueData.map((item, i) => {
                  const pct = packageTotal > 0 ? ((item.value / packageTotal) * 100).toFixed(1) : "0.0";
                  return (
                    <div key={`${item.id}-legend`} className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: colors[i % colors.length] }} />
                        <span className="truncate">{item.name}</span>
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0">{pct}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="mx-5 mb-5 h-[250px] rounded-xl bg-white/[0.02] flex items-center justify-center text-sm text-muted-foreground">
              No package distribution data for the selected period.
            </div>
          )}
        </div>
      </div>
    </>
  );
}
