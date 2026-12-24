import { format, isSameDay } from "date-fns";
import { ChevronLeft, ChevronRight, PartyPopper } from "lucide-react";
import { cn } from "@/lib/utils";

interface DaySelectorProps {
  /** The days to show - the public schedule passes one week (7). */
  days: Date[];
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  /** Optional class-count per `yyyy-MM-dd`, shown as a sub-label (matches the admin day strip). */
  countByDate?: Map<string, number>;
  /** Days (`yyyy-MM-dd`) that hold a special class - marked with a badge on the card. */
  specialDates?: Set<string>;
  /** Show the previous / next set of days. An arrow without a handler is disabled. */
  onPrevious?: () => void;
  onNext?: () => void;
  canGoPrevious?: boolean;
  canGoNext?: boolean;
}

/**
 * The daily view's day strip: a fixed row of equal cards that fills the width - no
 * sideways scrolling. The arrows page through the days a whole set at a time.
 */
export default function DaySelector({
  days,
  selectedDate,
  onSelectDate,
  countByDate,
  specialDates,
  onPrevious,
  onNext,
  canGoPrevious = !!onPrevious,
  canGoNext = !!onNext,
}: DaySelectorProps) {
  const today = new Date();

  const arrowCls = (enabled: boolean) =>
    cn(
      "shrink-0 inline-flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-xl border transition-colors",
      enabled
        ? "bg-card border-border text-foreground hover:border-accent/50 cursor-pointer"
        : "bg-card/40 border-border/40 text-muted-foreground/30 cursor-not-allowed"
    );

  return (
    <div className="flex items-center gap-1.5 sm:gap-3">
      <button
        type="button"
        onClick={onPrevious}
        disabled={!canGoPrevious}
        aria-label="Previous days"
        className={arrowCls(canGoPrevious)}
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      <div
        className="grid min-w-0 flex-1 gap-1.5 py-2 sm:gap-3"
        style={{ gridTemplateColumns: `repeat(${Math.max(days.length, 1)}, minmax(0, 1fr))` }}
      >
        {days.map((day) => {
          const isSelected = isSameDay(day, selectedDate);
          const isToday = isSameDay(day, today);
          const count = countByDate?.get(format(day, "yyyy-MM-dd"));
          const hasSpecial = !!specialDates?.has(format(day, "yyyy-MM-dd"));
          const isEmpty = count === 0;

          return (
            <button
              key={day.toISOString()}
              type="button"
              onClick={() => onSelectDate(day)}
              aria-pressed={isSelected}
              className={cn(
                "relative flex min-w-0 flex-col items-center gap-1.5 rounded-xl border px-1 py-3 transition-all sm:gap-2 sm:py-5",
                isSelected
                  ? "bg-accent text-background border-accent"
                  : isToday
                    ? "bg-card border-accent hover:-translate-y-[5px] hover:[box-shadow:0_5px_0_hsl(var(--accent))]"
                    : "bg-card border-white/10 hover:border-accent hover:-translate-y-[5px] hover:[box-shadow:0_5px_0_hsl(var(--accent))]",
                !isSelected && isEmpty && "opacity-50 hover:opacity-80"
              )}
            >
              {hasSpecial && <SpecialDayBadge />}

              {/* Day name */}
              <span
                className={cn(
                  "text-[10px] sm:text-xs font-semibold uppercase tracking-wider leading-none",
                  isSelected ? "text-background/80" : isToday ? "text-accent" : "text-muted-foreground"
                )}
              >
                {format(day, "EEE")}
              </span>

              {/* Date number */}
              <span
                className={cn(
                  "text-lg sm:text-3xl lg:text-4xl font-black leading-none tabular-nums",
                  isSelected ? "text-background" : isToday ? "text-accent" : "text-foreground"
                )}
              >
                {format(day, "d")}
              </span>

              {/* Sub-label: class count when known, else the month. Too wide for a phone card. */}
              <span
                className={cn(
                  "hidden sm:block truncate max-w-full text-[11px] lg:text-xs font-medium leading-none min-h-[12px]",
                  isSelected
                    ? "text-background/70"
                    : count && count > 0
                      ? "text-foreground/55"
                      : "text-muted-foreground/45"
                )}
              >
                {count === undefined
                  ? format(day, "MMM")
                  : count > 0
                    ? `${count} ${count === 1 ? "class" : "classes"}`
                    : "No class"}
              </span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onNext}
        disabled={!canGoNext}
        aria-label="Next days"
        className={arrowCls(canGoNext)}
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}

/**
 * The mark on a day that holds a special class: an orange badge on the card's corner, the
 * colour special classes carry across the schedule (card stripe, legend).
 */
export function SpecialDayBadge({ className }: { className?: string }) {
  return (
    <span
      title="Special class"
      className={cn(
        "absolute -right-1.5 -top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-orange-500 text-white ring-2 ring-background sm:h-6 sm:w-6",
        className,
      )}
    >
      <PartyPopper className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
      <span className="sr-only">Special class</span>
    </span>
  );
}
