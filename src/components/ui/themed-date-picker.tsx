import { useEffect, useMemo, useState } from "react";
import { CalendarIcon } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

/**
 * The app's only date selector - admin, coach and member alike.
 * The whole field opens a panel with Month and Year lists, the month grid (Sunday first) and
 * Clear date. From 640 px it hangs under the field; below that it opens centred, because a
 * popover pinned to a field near a phone's edge is clipped. It sits at z-[100] so it opens
 * above the portal's sheets and dialogs (z-[80]–[90]); its lists sit above it.
 *
 * `className` styles the field box, so a page passes its own field class (DESKTOP_FIELD,
 * PHONE_FIELD, Sign In's input) and the field matches its neighbours; the panel never changes.
 * A birth date spreads `birthDatePickerProps` (src/lib/datePickerRanges.ts).
 */
type ThemedDatePickerProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  /** Clear date in the panel; pass false on a required field. */
  allowClear?: boolean;
  align?: "start" | "center" | "end";
  minDate?: string;
  /** Latest selectable date (YYYY-MM-DD) - a birth date passes today. */
  maxDate?: string;
  /** First year in the Year list when there is no `minDate` (default 1990 - too late for a birth date). */
  fromYear?: number;
  /** Month an empty field opens on (YYYY-MM-DD); default this month, or the min/max date's. */
  openTo?: string;
  id?: string;
  /** Accessible name when no `<label htmlFor>` points at `id`. */
  ariaLabel?: string;
  invalid?: boolean;
};

const PHONE_BREAKPOINT = 640;

const fromIsoDate = (value: string) => {
  if (!value) return undefined;
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const toIsoDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const fmtDisplay = (d: Date) =>
  `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;

const monthNames = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];

const firstOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

export default function ThemedDatePicker({
  value,
  onChange,
  placeholder = "DD/MM/YYYY",
  className,
  disabled,
  allowClear = true,
  align = "start",
  minDate,
  maxDate,
  fromYear = 1990,
  openTo,
  id,
  ariaLabel,
  invalid,
}: ThemedDatePickerProps) {
  const [open, setOpen] = useState(false);
  const phone = useIsMobile(PHONE_BREAKPOINT);
  const selectedDate = useMemo(() => fromIsoDate(value), [value]);
  const minSelectableDate = useMemo(() => fromIsoDate(minDate || ""), [minDate]);
  const maxSelectableDate = useMemo(() => fromIsoDate(maxDate || ""), [maxDate]);

  const minYear = minSelectableDate ? minSelectableDate.getFullYear() : fromYear;
  const maxYear = maxSelectableDate ? maxSelectableDate.getFullYear() : new Date().getFullYear() + 10;
  const yearOptions = useMemo(
    () => Array.from({ length: maxYear - minYear + 1 }, (_, i) => minYear + i),
    [maxYear, minYear],
  );

  const restingMonth = () => {
    if (selectedDate) return firstOfMonth(selectedDate);
    const start = fromIsoDate(openTo || "");
    if (start) return firstOfMonth(start);
    const now = firstOfMonth(new Date());
    if (minSelectableDate && now < firstOfMonth(minSelectableDate)) return firstOfMonth(minSelectableDate);
    if (maxSelectableDate && now > firstOfMonth(maxSelectableDate)) return firstOfMonth(maxSelectableDate);
    return now;
  };
  const [displayMonth, setDisplayMonth] = useState<Date>(restingMonth);

  useEffect(() => {
    const parsed = fromIsoDate(value);
    if (!parsed) return;
    const selectedMonth = firstOfMonth(parsed);
    setDisplayMonth((prev) => {
      if (prev.getFullYear() === selectedMonth.getFullYear() && prev.getMonth() === selectedMonth.getMonth()) return prev;
      return selectedMonth;
    });
  }, [value]);

  useEffect(() => {
    const parsedMin = fromIsoDate(minDate || "");
    if (!parsedMin) return;
    const minMonth = firstOfMonth(parsedMin);
    setDisplayMonth((prev) => (prev < minMonth ? minMonth : prev));
  }, [minDate]);

  const openChange = (next: boolean) => {
    // An empty field opens where it was asked to every time, not where the last browse ended.
    if (next && !selectedDate) setDisplayMonth(restingMonth());
    setOpen(next);
  };

  const handleSelect = (date: Date | undefined) => {
    if (!date) return;
    onChange(toIsoDate(date));
    setOpen(false);
  };

  const field = (
    <button
      id={id}
      type="button"
      disabled={disabled}
      aria-label={ariaLabel}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-invalid={invalid || undefined}
      onClick={phone ? () => openChange(true) : undefined}
      className={cn(
        "flex w-full items-center justify-between gap-2 rounded-xl bg-card border border-border px-3 h-9 text-left text-sm transition-colors",
        disabled && "opacity-50 pointer-events-none",
        className,
        invalid && "border-destructive",
        open && "border-accent bg-accent/5",
      )}
    >
      <span className={cn("min-w-0 flex-1 truncate select-none", selectedDate ? "text-foreground" : "text-muted-foreground")}>
        {selectedDate ? fmtDisplay(selectedDate) : placeholder}
      </span>
      <span className="group/pick flex-none p-1" aria-hidden>
        <CalendarIcon
          className={cn(
            "w-4 h-4 scale-[1.2] transition-all duration-150",
            open ? "text-accent scale-[1.56]" : "text-muted-foreground group-hover/pick:scale-[1.56] group-hover/pick:text-accent",
          )}
        />
      </span>
    </button>
  );

  const selectTrigger =
    "h-8 text-xs rounded-xl bg-background border-border focus:ring-0 focus:ring-offset-0 data-[state=open]:border-accent data-[state=open]:bg-accent/5 transition-colors";
  const panel = (
    <>
      <div className="grid grid-cols-2 gap-2 border-b border-border bg-card p-3">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Month</span>
          <Select
            value={String(displayMonth.getMonth())}
            onValueChange={(v) => setDisplayMonth((prev) => new Date(prev.getFullYear(), Number(v), 1))}
          >
            <SelectTrigger aria-label="Month" className={selectTrigger}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="z-[110]">
              {monthNames.map((name, i) => (
                <SelectItem key={name} value={String(i)} className="text-xs">{name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Year</span>
          <Select
            value={String(displayMonth.getFullYear())}
            onValueChange={(v) => setDisplayMonth((prev) => new Date(Number(v), prev.getMonth(), 1))}
          >
            <SelectTrigger aria-label="Year" className={selectTrigger}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="z-[110]">
              {yearOptions.map((y) => (
                <SelectItem key={y} value={String(y)} className="text-xs">{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <Calendar
        mode="single"
        selected={selectedDate}
        onSelect={handleSelect}
        disabled={
          minSelectableDate || maxSelectableDate
            ? (d) => (minSelectableDate && d < minSelectableDate) || (maxSelectableDate && d > maxSelectableDate)
            : undefined
        }
        month={displayMonth}
        onMonthChange={setDisplayMonth}
        weekStartsOn={0}
        fixedWeeks
        captionLayout="buttons"
        className="p-4"
        classNames={{
          month: "space-y-3",
          caption: "grid grid-cols-[2rem_1fr_2rem] items-center gap-2",
          caption_label: "text-center text-base font-semibold text-foreground",
          nav: "contents",
          nav_button: "h-8 w-8 rounded-xl bg-card border border-border p-0 text-foreground hover:border-accent/50 transition-colors inline-flex items-center justify-center",
          nav_button_previous: "col-start-1 row-start-1",
          nav_button_next: "col-start-3 row-start-1",
          head_cell: "w-9 text-xs font-medium text-muted-foreground",
          day: "h-9 w-9 rounded-md p-0 text-sm text-foreground hover:bg-accent/10",
          day_today: "bg-accent/20 text-foreground",
          day_selected: "bg-accent text-background hover:bg-accent/90",
          day_outside: "text-muted-foreground/40",
          day_disabled: "text-muted-foreground/25 opacity-50",
        }}
        initialFocus
      />
      {allowClear && value && (
        <div className="border-t border-border p-2">
          <Button type="button" variant="ghost" size="sm" className="w-full text-xs" onClick={() => { onChange(""); setOpen(false); }}>
            Clear date
          </Button>
        </div>
      )}
    </>
  );

  if (phone)
    return (
      <>
        {field}
        <DialogPrimitive.Root open={open} onOpenChange={openChange}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-[100] bg-black/70 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
            <DialogPrimitive.Content
              aria-describedby={undefined}
              className="fixed left-1/2 top-1/2 z-[100] w-auto max-w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-md outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
            >
              <DialogPrimitive.Title className="sr-only">{ariaLabel || "Pick a date"}</DialogPrimitive.Title>
              {panel}
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      </>
    );

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger asChild>{field}</PopoverTrigger>
      <PopoverContent className="z-[100] w-auto max-w-[92vw] overflow-hidden p-0" align={align} side="bottom">
        {panel}
      </PopoverContent>
    </Popover>
  );
}
