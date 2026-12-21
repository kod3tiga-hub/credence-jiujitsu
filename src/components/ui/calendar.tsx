import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker } from "react-day-picker";

import { cn } from "@/lib/utils";

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3", className)}
      classNames={{
        months: "flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0",
        month: "space-y-3",
        caption: "flex justify-center pt-1 relative items-center",
        caption_label: "text-sm font-semibold text-foreground",
        nav: "space-x-1 flex items-center",
        nav_button:
          "h-7 w-7 rounded-xl bg-card border border-border p-0 text-foreground hover:border-accent/50 transition-colors inline-flex items-center justify-center",
        nav_button_previous: "absolute left-1",
        nav_button_next: "absolute right-1",
        table: "w-full border-collapse space-y-1",
        head_row: "flex",
        head_cell: "w-9 text-xs font-medium text-muted-foreground",
        row: "flex w-full mt-2",
        cell:
          "h-9 w-9 text-center text-sm p-0 relative " +
          "[&:has([aria-selected].day-range-end)]:rounded-r-md " +
          "[&:has([aria-selected].day-outside)]:bg-accent/10 " +
          "[&:has([aria-selected])]:bg-accent/10 " +
          "first:[&:has([aria-selected])]:rounded-l-md " +
          "last:[&:has([aria-selected])]:rounded-r-md " +
          "focus-within:relative focus-within:z-20",
        day: "h-9 w-9 rounded-md p-0 text-sm text-foreground hover:bg-accent/10 inline-flex items-center justify-center font-normal aria-selected:opacity-100",
        day_range_end: "day-range-end",
        day_selected:
          "bg-accent text-background hover:bg-accent/90 focus:bg-accent focus:text-background",
        day_today: "bg-accent/20 text-foreground",
        day_outside:
          "day-outside text-muted-foreground/40 opacity-70 aria-selected:bg-accent/10 aria-selected:text-muted-foreground/40 aria-selected:opacity-30",
        day_disabled: "text-muted-foreground/25 opacity-50",
        day_range_middle: "aria-selected:bg-accent/20 aria-selected:text-foreground",
        day_hidden: "invisible",
        ...classNames,
      }}
      components={{
        IconLeft: ({ ..._props }) => <ChevronLeft className="h-4 w-4" />,
        IconRight: ({ ..._props }) => <ChevronRight className="h-4 w-4" />,
      }}
      {...props}
    />
  );
}
Calendar.displayName = "Calendar";

export { Calendar };
