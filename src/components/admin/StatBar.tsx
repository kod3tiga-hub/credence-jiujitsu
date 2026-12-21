import { cn } from "@/lib/utils";
import { ReactNode, useLayoutEffect, useRef } from "react";
import { STATUS_TONE_TEXT, type StatusTone } from "@/lib/statusTone";

export interface StatItem {
  label: ReactNode;
  value: ReactNode;
  /** The status the number counts - the tone its chip has (`statValueToneClass`). Omit for white. */
  tone?: StatusTone;
  /** A rate judged against thresholds (capacity, renewal), not a count - its tone shows at 0 too. */
  grade?: boolean;
  valueClass?: string;
  sublabel?: string;
  trend?: ReactNode;
  onClick?: () => void;
  /** A second gesture on the same cell - Members List filters its table with it. */
  onDoubleClick?: () => void;
  isActive?: boolean;
  /** The cell's filter is applied to the list below - drawn as an accent outline. */
  isFiltered?: boolean;
  /** Hover hint (what a click / double-click does). */
  title?: string;
}

/**
 * The label/value typography of one stat cell, exported so a page that has to
 * hand-roll a cell (CoachDetail's editable stats) stays on the same scale.
 * A label that does not fit wraps onto a second line rather than being cut ("WAITING FOR V…").
 */
export const STAT_LABEL_CLS =
  "text-[9px] sm:text-[10px] font-semibold tracking-[1.4px] sm:tracking-[2.2px] uppercase text-muted-foreground/60 mb-1.5 leading-snug line-clamp-2 break-words";

export const STAT_VALUE_CLS =
  "text-[26px] sm:text-[31px] font-display font-black tabular-nums leading-none tracking-[-0.015em]";

/** A count with no digit above zero ("0", "Rp 0", "0%", "0/0"). */
function isZeroValue(value: ReactNode): boolean {
  if (typeof value === "number") return value === 0;
  if (typeof value !== "string") return false;
  return /\d/.test(value) && !/[1-9]/.test(value);
}

/**
 * The colour of a stat number. A number is white unless it counts a status,
 * and then it takes the tone that status's chip has - the chip and the count of it always
 * match. A neutral status stays white (a big grey number reads as disabled), and so does a
 * zero count: a red "0 missed" is a false alarm (a `grade` keeps its tone - 0 % capacity is the
 * bad case). Grey is for a missing value ("-"), set by the page.
 */
export function statValueToneClass(tone: StatusTone | undefined, value: ReactNode, grade = false): string | undefined {
  if (!tone || tone === "neutral" || (!grade && isZeroValue(value))) return undefined;
  return STATUS_TONE_TEXT[tone];
}

/** Never shrink a value below this share of its own size (it would stop being readable). */
const MIN_VALUE_SCALE = 0.55;

/**
 * A value that shrinks just enough to fit its cell: a long amount ("Rp 7.760.000") in a narrow
 * cell would run past the edge and be clipped by the bar's rounded corners. A value that fits
 * keeps its size.
 */
function StatValue({ className, children, after }: { className?: string; children: ReactNode; after?: ReactNode }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const row = rowRef.current;
    const value = valueRef.current;
    if (!row || !value) return;
    const fit = () => {
      value.style.removeProperty("font-size");
      const room = row.clientWidth - (after ? (row.lastElementChild as HTMLElement | null)?.offsetWidth ?? 0 : 0);
      const need = value.scrollWidth;
      if (room <= 0 || need <= room) return;
      const base = parseFloat(getComputedStyle(value).fontSize);
      // "important": a page may size the value with an !important class (Payments: `!text-xl`).
      value.style.setProperty("font-size", `${Math.max(MIN_VALUE_SCALE, room / need) * base}px`, "important");
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    return () => observer.disconnect();
  }, [children, className, after]);

  return (
    <div ref={rowRef} className="flex items-baseline gap-1.5 min-w-0">
      <p ref={valueRef} className={cn(STAT_VALUE_CLS, "shrink-0 whitespace-nowrap", className)}>
        {children}
      </p>
      {after}
    </div>
  );
}

interface StatBarProps {
  stats: StatItem[];
  className?: string;
  itemClassName?: string;
}

export function StatBar({ stats, className, itemClassName }: StatBarProps) {
  return (
    // Below lg the bar wraps into a 2/3-column grid - a single flex row would squeeze
    // five cells into a phone width and truncate every label ("CHE…", "AVG …").
    // The -mb-px/-mr-px pulls the outer cell borders under the rounded clip, so the
    // same per-cell border draws grid lines on mobile and column dividers on desktop.
    <div className={cn("bg-card rounded-xl overflow-hidden", className)}>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:items-stretch -mb-px -mr-px">
        {stats.map((stat, i) => (
          <div
            key={i}
            onClick={stat.onClick}
            onDoubleClick={stat.onDoubleClick}
            title={stat.title}
            className={cn(
              "flex-1 flex flex-col justify-center px-3.5 py-3 sm:px-5 min-w-0 transition-colors",
              "border-b border-r border-white/[0.07]",
              itemClassName,
              (stat.onClick || stat.onDoubleClick) && "cursor-pointer select-none hover:bg-white/[0.04]",
              stat.isActive && "bg-accent/10",
              stat.isFiltered && "shadow-[inset_0_0_0_1px_hsl(var(--accent)/0.7)]",
            )}
          >
            <p className={STAT_LABEL_CLS}>
              {stat.label}
            </p>
            <StatValue
              className={cn(statValueToneClass(stat.tone, stat.value, stat.grade), stat.valueClass)}
              after={stat.sublabel ? (
                <span className="text-[10px] sm:text-[11px] font-bold tracking-[0.14em] sm:tracking-[0.18em] uppercase text-muted-foreground/50 truncate">
                  {stat.sublabel}
                </span>
              ) : undefined}
            >
              {stat.value}
            </StatValue>
            {stat.trend && <div className="mt-1.5">{stat.trend}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}
