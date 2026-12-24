import { format } from "date-fns";
import { Pin, RotateCcw } from "lucide-react";
import WeekNavigator from "@/components/schedule/WeekNavigator";

interface Props {
  weekStart: Date;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onWeekSelect: (date: Date) => void;
  overridesCount: number;
  onResetWeek: () => void;
  /** Adds the one-line hint that a double-click opens a class's bookings. */
  canOpenBookings?: boolean;
}

/** Week-mode controls: navigator + the "editing week of …" info banner with reset. */
export default function ScheduleWeekControls({
  weekStart, onPrevWeek, onNextWeek, onWeekSelect, overridesCount, onResetWeek, canOpenBookings = false,
}: Props) {
  return (
    <>
      <div data-help="schedule-week-nav" className="flex justify-center p-3 border border-border/40 rounded-xl bg-card/50">
        <WeekNavigator
          currentWeekStart={weekStart}
          onPrevWeek={onPrevWeek}
          onNextWeek={onNextWeek}
          onWeekSelect={onWeekSelect}
        />
      </div>

      <div data-help="schedule-week-banner" className="text-xs text-muted-foreground bg-accent/5 border border-accent/20 rounded-md px-3 py-2 flex items-center gap-2">
        <Pin className="w-3.5 h-3.5 text-accent" />
        <span className="flex-1">
          Editing week of <strong>{format(weekStart, "MMM d, yyyy")}</strong>.
          Changes here only affect this specific week. Slots with a{" "}
          <Pin className="w-3 h-3 inline text-accent" /> badge are overridden.
          {canOpenBookings && " Double-click a class to see its bookings."}
        </span>
        {overridesCount > 0 && (
          <button
            type="button"
            data-help="schedule-reset-week"
            onClick={onResetWeek}
            className="ml-auto shrink-0 flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors"
            title="Remove all overrides for this week and revert to the recurring template"
          >
            <RotateCcw className="w-3 h-3" />
            Reset week
          </button>
        )}
      </div>
    </>
  );
}
