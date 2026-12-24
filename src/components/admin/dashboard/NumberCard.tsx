import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { formatIDR } from "@/lib/format";
import { STATUS_TONE_CLASS } from "@/lib/statusTone";
import { formatMeasure, type MeasureUnit } from "@/components/admin/measures/measures";

/** The dashboard's card surface. */
export const DASHBOARD_CARD_CLS = "bg-card rounded-xl";

/**
 * A number card's own surface: sage at 10 % instead of black, with its edge always drawn - hover
 * still brightens it. Only the dashboard's number cards.
 */
export const NUMBER_CARD_CLS = "bg-accent/10 rounded-xl border border-accent/25";

/** Counts from 0 up to `target` over `duration` ms (the dashboard numbers' entrance). */
function useCountUp(target: number, duration = 900, active = true): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!active) return;
    setValue(0);
    const start = performance.now();
    let raf: number;
    function tick(now: number) {
      const p = Math.min((now - start) / duration, 1);
      setValue(Math.round((1 - Math.pow(1 - p, 4)) * target));
      if (p < 1) raf = requestAnimationFrame(tick);
      else setValue(target);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, active, duration]);
  return active ? value : target;
}

/**
 * A dashboard number, counted up: a count (`1.234`) or rupiah (`Rp 1.234.000`). A rate or an age is
 * written at once (its decimals would flicker), and one that cannot be worked out is "-".
 */
export function KpiNumber({ value, unit = "count" }: { value: number | null; unit?: MeasureUnit }) {
  const counts = value != null && (unit === "count" || unit === "idr");
  const count = useCountUp(counts ? value : 0, 900, counts);
  if (!counts) return <>{formatMeasure(unit, value)}</>;
  return <>{unit === "idr" ? formatIDR(count) : count.toLocaleString("id-ID")}</>;
}

/** The pill under a number: neutral grey, white for a rise, amber for something to act on. */
export type NumberCardChipKind = "up" | "warn" | "neutral";

/**
 * A **number card** (today's four numbers and a built card shown as *Number*): the label, the big number, the line under it and a pill, the whole card a real link to the
 * page that lists what it counts. Two sit side by side on a phone, so the label, the number and the pill
 * step down a size there.
 */
export function NumberCard({
  label,
  value,
  unit = "count",
  sub,
  Icon,
  chip,
  hint,
  to,
  valueClassName,
  footer,
}: {
  label: string;
  value: number | null;
  unit?: MeasureUnit;
  sub: string;
  Icon?: ComponentType<{ className?: string }>;
  chip?: { text: string; kind: NumberCardChipKind };
  /** What a click opens, said on hover and to a screen reader. */
  hint: string;
  /** The page it opens. */
  to: string;
  /** The number's colour (a tone), when it is not the plain foreground. */
  valueClassName?: string;
  /** In place of the pill: a built card's change against the earlier period (`ReportDelta`). */
  footer?: ReactNode;
}) {
  const shown = unit === "count" && value != null ? String(value) : formatMeasure(unit, value);
  return (
    <Link
      to={to}
      title={hint}
      aria-label={`${label}: ${shown}. ${hint}`}
      className={cn(
        NUMBER_CARD_CLS,
        "flex flex-col p-4 sm:p-5 text-left",
        "hover:border-accent/50 transition-colors duration-200 cursor-pointer",
        "focus-visible:outline-none focus-visible:border-accent",
      )}
    >
      <div className="flex items-start justify-between gap-2 mb-3 sm:mb-4">
        <p className="text-[11px] sm:text-base font-display font-black tracking-[0.08em] sm:tracking-[0.12em] uppercase text-accent leading-tight">
          {label}
        </p>
        {Icon && (
          <div className="p-1.5 sm:p-2 rounded-lg bg-accent/10 shrink-0">
            <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-accent" />
          </div>
        )}
      </div>
      <p
        className={cn(
          "font-display font-black leading-none mb-1.5 tabular-nums tracking-[-0.015em]",
          // Rupiah is a long number: it steps down so it fits a quarter card.
          unit === "idr" ? "text-[20px] sm:text-[24px]" : "text-[28px] sm:text-[42px]",
          valueClassName,
        )}
      >
        <KpiNumber value={value} unit={unit} />
      </p>
      <p className="text-[11px] sm:text-xs text-foreground mb-3">{sub}</p>
      {footer}
      {chip && (
        <div>
          <span
            className={cn(
              "inline-block text-[10px] sm:text-xs px-2 sm:px-2.5 py-1 rounded-full font-semibold",
              chip.kind === "up" && "bg-white/10 text-foreground",
              chip.kind === "warn" && STATUS_TONE_CLASS.warning,
              chip.kind === "neutral" && "bg-muted text-muted-foreground",
            )}
          >
            {chip.text}
          </span>
        </div>
      )}
    </Link>
  );
}
