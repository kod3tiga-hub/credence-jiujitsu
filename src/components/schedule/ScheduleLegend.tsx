import { cn } from "@/lib/utils";
import { getScheduleClassColor } from "@/lib/scheduleClassColors";
import type { LegendEntry } from "@/services/schedule/publicSchedule";

interface ScheduleLegendProps {
  entries: LegendEntry[];
  activeKey: string | null;
  onChange: (key: string | null) => void;
  className?: string;
}

/**
 * The public timetable's interactive legend: each class is a chip, and clicking one
 * filters the schedule to it (the caller dims the cards that don't match).
 * Shared by `/schedule` and the homepage mini schedule.
 */
export default function ScheduleLegend({ entries, activeKey, onChange, className }: ScheduleLegendProps) {
  if (entries.length === 0) return null;

  return (
    <div className={cn("flex flex-wrap items-center justify-start gap-2", className)}>
      {entries.map(({ key, dotColor, label, resolvedKey }) => {
        const color = getScheduleClassColor(resolvedKey);
        const isActive = activeKey === key;
        const dimmed = activeKey !== null && !isActive;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(isActive ? null : key)}
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-all duration-200",
              isActive
                ? "border-accent/60 bg-accent/10 text-foreground"
                : "border-border/60 text-foreground/70 hover:border-accent/40 hover:text-foreground",
              dimmed && "opacity-40"
            )}
          >
            {dotColor ? (
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
            ) : (
              <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", color.dotClass)} />
            )}
            {label}
          </button>
        );
      })}
      {activeKey !== null && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="ml-1 rounded-full px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
        >
          Clear filter
        </button>
      )}
    </div>
  );
}
