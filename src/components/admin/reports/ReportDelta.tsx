import { cn } from "@/lib/utils";
import { formatChangePct, reportChangePct } from "@/lib/reportExport";

interface ReportDeltaProps {
  current: number | null | undefined;
  previous: number | null | undefined;
  /** For figures where lower is better (no-shows, members lost). */
  lowerIsBetter?: boolean;
  /** Overrides the default "vs previous" suffix. */
  suffix?: string;
}

/**
 * "▲ +12,5% vs previous" under a report KPI. Renders nothing when there is no comparison
 * period, and "was 0" when the previous value was 0 (no base for a percentage).
 */
export default function ReportDelta({ current, previous, lowerIsBetter = false, suffix = "vs previous" }: ReportDeltaProps) {
  if (previous == null) return null;
  const change = reportChangePct(current ?? 0, previous);
  if (change == null) {
    // The previous period had zero, so there is no percentage: "was 0" says it in two words.
    return <p className="text-[10px] leading-none text-muted-foreground/50">was 0</p>;
  }
  const good = lowerIsBetter ? change < 0 : change > 0;
  const color = change === 0 ? "text-muted-foreground/50" : good ? "text-accent" : "text-red-400";
  const arrow = change === 0 ? "—" : change > 0 ? "▲" : "▼";
  return (
    <p className={cn("text-[10px] leading-none truncate", color)} title={`Previous period: ${previous.toLocaleString("id-ID")}`}>
      {arrow} {formatChangePct(change)} <span className="text-muted-foreground/50">{suffix}</span>
    </p>
  );
}
