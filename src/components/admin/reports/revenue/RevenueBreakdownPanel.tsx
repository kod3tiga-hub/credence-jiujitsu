import { cn } from "@/lib/utils";
import type { BreakdownItem } from "./revenueReportSelectors";

interface Props {
  title: string;
  items: BreakdownItem[];
  emptyText: string;
  formatIDR: (amount: number) => string;
  /** Right-aligned count chip suffix, e.g. "Methods" / "Types". Omit to hide. */
  countLabel?: string;
  onItemClick?: (item: BreakdownItem) => void;
  activeKey?: string;
}

/**
 * Horizontal-bar revenue breakdown (method / transaction type / …). Bars are
 * scaled to the largest revenue in the set; share % is relative to period total.
 */
export default function RevenueBreakdownPanel({
  title,
  items,
  emptyText,
  formatIDR,
  countLabel,
  onItemClick,
  activeKey,
}: Props) {
  const maxRevenue = Math.max(1, ...items.map((i) => i.revenue));
  const clickable = Boolean(onItemClick);

  return (
    <div className="bg-card rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-5 pt-5 pb-3 flex-wrap">
        <h2 className="text-base font-black tracking-wide text-foreground">{title}</h2>
        {countLabel && (
          <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-muted-foreground/45 whitespace-nowrap">
            {items.length.toLocaleString("id-ID")} {countLabel}
          </span>
        )}
      </div>
      {items.length === 0 ? (
        <div className="mx-5 mb-5 h-[160px] rounded-xl bg-white/[0.02] flex items-center justify-center text-sm text-muted-foreground">
          {emptyText}
        </div>
      ) : (
        <div className="px-5 pb-5 space-y-4">
          {items.map((item) => {
            const barPct = ((item.revenue / maxRevenue) * 100).toFixed(1);
            const Row = clickable ? "button" : "div";
            return (
              <Row
                key={item.key}
                type={clickable ? "button" : undefined}
                onClick={clickable ? () => onItemClick!(item) : undefined}
                className={cn(
                  "block w-full text-left",
                  clickable && "-mx-1 rounded-lg px-1 py-0.5 transition-colors hover:bg-white/[0.03]",
                  activeKey === item.key && "bg-accent/5",
                )}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold text-sm capitalize">{item.label}</span>
                  <div className="flex items-center gap-3 text-right">
                    <span className="text-xs text-muted-foreground">{item.count.toLocaleString("id-ID")} txn</span>
                    <span className="font-black text-accent text-sm">{formatIDR(item.revenue)}</span>
                    <span className="text-xs text-muted-foreground">({item.sharePct.toFixed(1)}%)</span>
                  </div>
                </div>
                <div className="w-full h-2 bg-white/[0.06] rounded-full overflow-hidden">
                  <div className="h-full rounded-full bg-accent/70" style={{ width: `${barPct}%` }} />
                </div>
              </Row>
            );
          })}
        </div>
      )}
    </div>
  );
}
