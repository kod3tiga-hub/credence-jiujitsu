import { ChevronLeft, ChevronRight, CalendarIcon } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { format, startOfWeek, addDays, isSameWeek } from "date-fns";
import { useState } from "react";

interface WeekNavigatorProps {
  currentWeekStart: Date;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onWeekSelect?: (weekStart: Date) => void;
}

export default function WeekNavigator({ currentWeekStart, onPrevWeek, onNextWeek, onWeekSelect }: WeekNavigatorProps) {
  const weekEnd = addDays(currentWeekStart, 6);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const isCurrentWeek = isSameWeek(currentWeekStart, new Date(), { weekStartsOn: 1 });

  const sameMonth =
    currentWeekStart.getMonth() === weekEnd.getMonth() &&
    currentWeekStart.getFullYear() === weekEnd.getFullYear();
  const titleText = sameMonth
    ? format(currentWeekStart, "MMMM yyyy")
    : `${format(currentWeekStart, "MMM")} – ${format(weekEnd, "MMM yyyy")}`;
  const rangeSubLabel = sameMonth
    ? `${format(currentWeekStart, "d")} – ${format(weekEnd, "d MMM")}`
    : `${format(currentWeekStart, "d MMM")} – ${format(weekEnd, "d MMM")}`;

  const handleDateSelect = (date: Date | undefined) => {
    if (!date) return;
    onWeekSelect?.(startOfWeek(date, { weekStartsOn: 1 }));
    setCalendarOpen(false);
  };

  const jumpToToday = () => onWeekSelect?.(startOfWeek(new Date(), { weekStartsOn: 1 }));

  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      {onWeekSelect && (
        <>
          {/* Calendar picker */}
          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Pick a week"
                title="Pick a week"
                className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
              >
                <CalendarIcon className="w-4 h-4 text-foreground" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0 z-[60]" align="center" sideOffset={8}>
              <Calendar
                mode="single"
                selected={currentWeekStart}
                onSelect={handleDateSelect}
                initialFocus
                className="p-3 pointer-events-auto"
              />
            </PopoverContent>
          </Popover>

          <div className="w-px h-5 bg-border" aria-hidden />
        </>
      )}

      <button
        type="button"
        onClick={onPrevWeek}
        aria-label="Previous week"
        className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
      >
        <ChevronLeft className="w-4 h-4 text-foreground" />
      </button>

      {/* Center: month title + date range */}
      <div className="flex min-w-[140px] flex-col items-center leading-tight px-3">
        <p className="text-base font-semibold text-foreground">{titleText}</p>
        <p className="text-xs text-muted-foreground">{rangeSubLabel}</p>
      </div>

      <button
        type="button"
        onClick={onNextWeek}
        aria-label="Next week"
        className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
      >
        <ChevronRight className="w-4 h-4 text-foreground" />
      </button>

      {onWeekSelect && (
        <>
          <div className="w-px h-5 bg-border" aria-hidden />
          <button
            type="button"
            onClick={jumpToToday}
            disabled={isCurrentWeek}
            title="Jump to current week"
            className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            Today
          </button>
        </>
      )}
    </div>
  );
}
