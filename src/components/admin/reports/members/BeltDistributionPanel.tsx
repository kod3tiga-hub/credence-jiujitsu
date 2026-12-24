import { Star } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import BeltSwatch from "./BeltSwatch";
import type { BeltStripeDistribution, BeltStripeRow } from "./membersReportSelectors";

type BeltDistributionPanelProps = {
  adultDistribution: BeltStripeDistribution;
  kidsDistribution: BeltStripeDistribution;
};

// Opacity ramp: 0 stripes = darkest, 4 stripes = brightest.
const stripeOpacity = (stripe: number) => 0.32 + (Math.min(4, stripe) / 4) * 0.68;

function StripeBar({ row, maxTotal }: { row: BeltStripeRow; maxTotal: number }) {
  return (
    <div className="flex-1 h-6 rounded-md bg-white/[0.03] overflow-hidden">
      <div className="h-full flex" style={{ width: `${(row.total / maxTotal) * 100}%` }}>
        {row.stripes.map((count, stripe) =>
          count > 0 ? (
            <div
              key={stripe}
              className="h-full"
              style={{
                width: `${(count / row.total) * 100}%`,
                background: row.color,
                opacity: stripeOpacity(stripe),
              }}
            />
          ) : null,
        )}
      </div>
    </div>
  );
}

function StripeBreakdown({ row }: { row: BeltStripeRow }) {
  return (
    <div>
      <div className="text-xs font-semibold mb-1">{row.label} · {row.total.toLocaleString("id-ID")}</div>
      <div className="space-y-0.5">
        {row.stripes.map((count, stripe) => (
          <div key={stripe} className="flex items-center justify-between gap-4 text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: row.color, opacity: stripeOpacity(stripe) }} />
              {stripe} {stripe === 1 ? "stripe" : "stripes"}
            </span>
            <span className="tabular-nums text-muted-foreground">{count.toLocaleString("id-ID")}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SummaryBar({ rows, totalRanked }: { rows: BeltStripeRow[]; totalRanked: number }) {
  const summaryRows = rows.filter((r) => r.total > 0);
  if (summaryRows.length === 0) return null;
  return (
    <div>
      <div className="h-4 rounded-full overflow-hidden flex bg-white/[0.03]">
        {summaryRows.map((row) => (
          <div key={row.key} className="h-full flex" style={{ width: `${(row.total / totalRanked) * 100}%` }}>
            {row.stripes.map((count, stripe) =>
              count > 0 ? (
                <div
                  key={stripe}
                  className="h-full"
                  style={{ width: `${(count / row.total) * 100}%`, background: row.color, opacity: stripeOpacity(stripe) }}
                />
              ) : null,
            )}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 mt-2 text-[10px] text-muted-foreground/50">
        <span>0</span>
        {[0, 1, 2, 3, 4].map((stripe) => (
          <span
            key={stripe}
            className="w-5 h-2.5 rounded-sm"
            style={{ background: "hsl(var(--foreground))", opacity: stripeOpacity(stripe) }}
          />
        ))}
        <span>4 stripes · darker = fewer</span>
      </div>
    </div>
  );
}

function BeltSection({
  label,
  distribution,
  showAvgStripes,
}: {
  label: string;
  distribution: BeltStripeDistribution;
  showAvgStripes: boolean;
}) {
  const { totalRanked, avgStripesBluePlus, dominant, maxTotal, rows } = distribution;

  return (
    <div className="px-5 pb-5">
      {/* Section header */}
      <div className="flex items-center justify-between mb-3 pt-4 border-t border-white/[0.06]">
        <span className="text-[10px] font-black tracking-[0.18em] uppercase text-muted-foreground/60">
          {label}
        </span>
        <div className="flex items-center gap-4">
          {dominant && (
            <div className="flex items-center gap-1.5">
              <BeltSwatch belt={dominant.key} stripes={Math.round(dominant.avgStripes)} width={36} height={14} />
              <span className="text-[10px] text-muted-foreground/60">{dominant.label}</span>
            </div>
          )}
          {showAvgStripes && avgStripesBluePlus > 0 && (
            <span className="text-[10px] text-muted-foreground/50 inline-flex items-center gap-1">
              {avgStripesBluePlus.toFixed(1)} <Star className="w-2.5 h-2.5" /> avg blue+
            </span>
          )}
          <span className="text-[10px] font-bold tabular-nums text-muted-foreground/50">
            {totalRanked.toLocaleString("id-ID")} ranked
          </span>
        </div>
      </div>

      {totalRanked === 0 ? (
        <div className="h-[80px] rounded-xl bg-white/[0.02] flex items-center justify-center text-xs text-muted-foreground">
          No ranked members
        </div>
      ) : (
        <>
          <div className="mb-4">
            <SummaryBar rows={rows} totalRanked={totalRanked} />
          </div>
          <div className="space-y-2.5">
            {rows.map((row) => (
              <Tooltip key={row.key} delayDuration={200}>
                <TooltipTrigger asChild>
                  <div className="flex items-center gap-3 cursor-default">
                    <BeltSwatch belt={row.key} stripes={Math.round(row.avgStripes)} />
                    <span className="w-20 shrink-0 text-sm font-bold truncate">{row.label}</span>
                    <StripeBar row={row} maxTotal={maxTotal} />
                    <span className="w-10 shrink-0 text-right text-lg font-black tabular-nums">{row.total.toLocaleString("id-ID")}</span>
                    <span className="w-14 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{row.pct.toFixed(1)}%</span>
                  </div>
                </TooltipTrigger>
                <TooltipContent side="top">
                  <StripeBreakdown row={row} />
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function BeltDistributionPanel({ adultDistribution, kidsDistribution }: BeltDistributionPanelProps) {
  const totalRanked = adultDistribution.totalRanked + kidsDistribution.totalRanked;

  return (
    <div data-help="reports-belts" className="bg-card rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-5 pt-5 pb-3 flex-wrap">
        <h2 className="text-base font-black tracking-wide text-foreground">BELT DISTRIBUTION</h2>
        <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-muted-foreground/45 whitespace-nowrap">
          {totalRanked.toLocaleString("id-ID")} Ranked · Adults &amp; Kids
        </span>
      </div>

      {/* Summary KPI row */}
      <div className="mx-5 mb-2 grid grid-cols-2 sm:grid-cols-4 rounded-xl border border-border/70 overflow-hidden">
        <div className="px-4 py-3 border-r border-b sm:border-b-0 border-border/50">
          <p className="text-[10px] font-semibold tracking-[1.5px] uppercase text-muted-foreground/50 mb-1.5">Total ranked</p>
          <p className="text-2xl font-display font-black tabular-nums leading-none">{totalRanked.toLocaleString("id-ID")}</p>
        </div>
        <div className="px-4 py-3 border-b sm:border-b-0 sm:border-r border-border/50">
          <p className="text-[10px] font-semibold tracking-[1.5px] uppercase text-muted-foreground/50 mb-1.5">Adults ranked</p>
          <p className="text-2xl font-display font-black tabular-nums leading-none">{adultDistribution.totalRanked.toLocaleString("id-ID")}</p>
        </div>
        <div className="px-4 py-3 border-r border-border/50">
          <p className="text-[10px] font-semibold tracking-[1.5px] uppercase text-muted-foreground/50 mb-1.5">Kids ranked</p>
          <p className="text-2xl font-display font-black tabular-nums leading-none">{kidsDistribution.totalRanked.toLocaleString("id-ID")}</p>
        </div>
        <div className="px-4 py-3">
          <p className="text-[10px] font-semibold tracking-[1.5px] uppercase text-muted-foreground/50 mb-1.5">Avg stripes · blue+</p>
          <p className="text-2xl font-display font-black tabular-nums leading-none inline-flex items-center gap-1.5">
            {adultDistribution.avgStripesBluePlus.toFixed(1)}
            <Star className="w-4 h-4 text-muted-foreground/40" />
          </p>
        </div>
      </div>

      {/* Adult belts */}
      <BeltSection
        label="Adults · White → Blue → Purple → Brown → Black"
        distribution={adultDistribution}
        showAvgStripes={false}
      />

      {/* Kids belts */}
      <BeltSection
        label="Kids · White → Grey/White → … → Green/Black (IBJJF)"
        distribution={kidsDistribution}
        showAvgStripes={false}
      />
    </div>
  );
}
