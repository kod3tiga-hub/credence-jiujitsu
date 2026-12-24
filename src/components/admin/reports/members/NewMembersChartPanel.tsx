import { useState } from "react";
import { cn } from "@/lib/utils";
import ReportSegmentToggle from "./ReportSegmentToggle";

type NewMembersMode = "count" | "cumulative";

type NewMembersChartPoint = {
  period: string;
  newMembers: number;
  chartValue: number;
};

type NewMembersChartPanelProps = {
  mode: NewMembersMode;
  onModeChange: (mode: NewMembersMode) => void;
  isEmpty: boolean;
  data: NewMembersChartPoint[];
  barColor: string;
};

const H = 230;
const PAD_TOP = 10;
const PAD_BOTTOM = 8;
const Y_AXIS_W = 30;
const PLOT_H = H - PAD_TOP - PAD_BOTTOM;

const MODE_OPTIONS: { value: NewMembersMode; label: string }[] = [
  { value: "count", label: "Count" },
  { value: "cumulative", label: "Cumulative" },
];

const buildNiceTicks = (rawMax: number): { ticks: number[]; scaleMax: number } => {
  if (rawMax <= 0) return { ticks: [0, 1, 2, 3, 4], scaleMax: 4 };
  const rough = rawMax / 4;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / pow;
  const niceStep = Math.max(1, (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * pow);
  const scaleMax = (Math.floor(rawMax / niceStep) + 1) * niceStep;
  const count = Math.round(scaleMax / niceStep);
  return { ticks: Array.from({ length: count + 1 }, (_, i) => i * niceStep), scaleMax };
};

export default function NewMembersChartPanel({ mode, onModeChange, isEmpty, data, barColor }: NewMembersChartPanelProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const peak = Math.max(1, ...data.map((item) => item.chartValue));
  const { ticks, scaleMax } = buildNiceTicks(peak);

  const n = data.length;
  const isDense = n > 12;
  const labelStride = isDense ? Math.ceil(n / 8) : 1;
  const isLabeledIndex = (i: number) => i % labelStride === 0 || i === n - 1;

  const barPct = (value: number) => (value > 0 ? Math.max(1.5, (value / scaleMax) * 100) : 0);
  const hovered = hoveredIndex != null ? data[hoveredIndex] : null;
  const modeLabel = mode === "count" ? "New members" : "Cumulative";

  return (
    <div data-help="reports-new-members-chart" className="bg-card rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-5 pt-5 pb-3 flex-wrap">
        <h2 className="text-base font-black tracking-wide text-foreground">NEW MEMBERS</h2>
        <ReportSegmentToggle data-help="reports-new-members-mode" value={mode} options={MODE_OPTIONS} onChange={onModeChange} />
      </div>

      {isEmpty ? (
        <div className="mx-5 mb-5 rounded-xl bg-white/[0.02] flex items-center justify-center text-sm text-muted-foreground" style={{ height: H }}>
          No new members in the selected period.
        </div>
      ) : (
        <div className="px-5 pb-4">
          <div className="relative" style={{ height: H }}>
            {/* Grid lines + Y-axis labels */}
            {ticks.map((tickValue) => {
              const top = PAD_TOP + (1 - tickValue / scaleMax) * PLOT_H;
              return (
                <div key={`grid-${tickValue}`}>
                  <div className="absolute right-0 border-t border-dashed border-border/50" style={{ top, left: Y_AXIS_W }} />
                  <div className="absolute left-0 text-[10px] tabular-nums text-muted-foreground/50 -translate-y-1/2" style={{ top }}>
                    {tickValue}
                  </div>
                </div>
              );
            })}

            {/* Bars */}
            <div className="absolute right-0 flex items-end gap-2" style={{ left: Y_AXIS_W, top: PAD_TOP, height: PLOT_H }}>
              {data.map((item, index) => {
                const isHovered = index === hoveredIndex;
                return (
                  <div
                    key={item.period}
                    className="flex-1 h-full flex items-end justify-center cursor-default"
                    onMouseEnter={() => setHoveredIndex(index)}
                    onMouseLeave={() => setHoveredIndex(null)}
                  >
                    <div
                      className={cn(
                        "w-full max-w-[56px] rounded-t-md transition-all",
                        hoveredIndex != null && !isHovered && "opacity-40",
                      )}
                      style={{ height: `${barPct(item.chartValue)}%`, backgroundColor: barColor }}
                    />
                  </div>
                );
              })}

              {/* Hover tooltip - anchored above the hovered bar's tip */}
              {hovered && (
                <div
                  className="absolute z-10 -translate-x-1/2 pointer-events-none rounded-lg border border-border/70 bg-background/90 backdrop-blur px-3 py-2 text-xs shadow-lg whitespace-nowrap"
                  style={{
                    left: `${((hoveredIndex + 0.5) / n) * 100}%`,
                    bottom: `calc(${barPct(hovered.chartValue)}% + 8px)`,
                  }}
                >
                  <div className="text-muted-foreground mb-1">{hovered.period}</div>
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: barColor }} />
                    <span>{modeLabel}: {hovered.chartValue.toLocaleString("id-ID")}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* X-axis labels */}
          <div className="flex gap-2 mt-1.5" style={{ paddingLeft: Y_AXIS_W }}>
            {data.map((item, index) => (
              <div
                key={item.period}
                className={cn(
                  "flex-1 text-[10px] text-center leading-snug truncate",
                  index === hoveredIndex ? "text-accent font-semibold" : "text-muted-foreground/50",
                )}
                title={item.period}
              >
                {isLabeledIndex(index) ? item.period : ""}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
