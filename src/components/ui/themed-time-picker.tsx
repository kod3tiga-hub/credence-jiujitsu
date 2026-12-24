import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Clock } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { minuteOptions, parseTimeOfDay, toTimeOfDay } from "@/lib/timeOfDay";
import { cn } from "@/lib/utils";

/**
 * The admin time field - the time twin of `ThemedDatePicker`.
 *
 * A native `<input type="time">` cannot be styled: its clock icon is black on the dark
 * card (invisible) and its drop-down is the OS list with a blue highlight. This field is
 * a typed "HH:MM" text box (accepts "1800", "18.00", "18") plus a clock button that opens
 * hour / minute columns in the system design.
 */
type ThemedTimePickerProps = {
  /** "HH:MM" (a database "HH:MM:SS" is read too); "" = no time yet. */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Minutes offered in the list (typing still takes any minute). Default 5. */
  minuteStep?: number;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  autoFocus?: boolean;
  id?: string;
  "aria-label"?: string;
  "data-help"?: string;
};

const pad = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, i) => i);

/** Scroll a column so its selected item sits in the middle - never `scrollIntoView`,
 *  which would also scroll the dialog underneath. */
function centerSelected(column: HTMLElement | null) {
  const selected = column?.querySelector<HTMLElement>("[data-selected='true']");
  if (!column || !selected) return;
  column.scrollTop = selected.offsetTop - column.clientHeight / 2 + selected.offsetHeight / 2;
}

export default function ThemedTimePicker({
  value,
  onChange,
  disabled,
  minuteStep = 5,
  placeholder = "HH:MM",
  className,
  inputClassName,
  autoFocus,
  id,
  "aria-label": ariaLabel,
  "data-help": dataHelp,
}: ThemedTimePickerProps) {
  const current = toTimeOfDay(value);
  const [draft, setDraft] = useState(current);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const hourColumn = useRef<HTMLDivElement>(null);
  const minuteColumn = useRef<HTMLDivElement>(null);

  // Follow the value from outside while the admin is not typing in the box.
  useEffect(() => {
    if (!focused) setDraft(current);
  }, [current, focused]);

  const hour = current ? Number(current.slice(0, 2)) : undefined;
  const minute = current ? Number(current.slice(3, 5)) : undefined;
  const minutes = useMemo(() => minuteOptions(minuteStep, minute), [minuteStep, minute]);

  useLayoutEffect(() => {
    if (!open) return;
    // The content mounts in the same commit; wait one frame for its layout.
    const frame = requestAnimationFrame(() => {
      centerSelected(hourColumn.current);
      centerSelected(minuteColumn.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const commitDraft = () => {
    const parsed = parseTimeOfDay(draft);
    if (parsed) {
      if (parsed !== current) onChange(parsed);
      setDraft(parsed);
    } else {
      setDraft(current); // not a time - put the last good value back
    }
  };

  const pickHour = (h: number) => onChange(`${pad(h)}:${pad(minute ?? 0)}`);
  const pickMinute = (m: number) => {
    onChange(`${pad(hour ?? 0)}:${pad(m)}`);
    setOpen(false);
  };

  // A Radix Dialog locks wheel/touch scrolling outside itself, and this list is portalled
  // to <body>; stopping the event here lets the columns scroll inside a dialog.
  const keepScroll = {
    onWheel: (e: React.WheelEvent) => e.stopPropagation(),
    onTouchMove: (e: React.TouchEvent) => e.stopPropagation(),
  };

  const itemCls = (selected: boolean) =>
    cn(
      "h-8 w-12 shrink-0 rounded-lg text-sm tabular-nums transition-colors",
      selected ? "bg-accent text-background font-semibold" : "text-foreground hover:bg-accent/10",
    );

  return (
    <div
      data-help={dataHelp}
      className={cn(
        "flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 transition-colors",
        "focus-within:border-accent focus-within:bg-accent/5",
        open && "border-accent bg-accent/5",
        disabled && "opacity-50 pointer-events-none",
        className,
      )}
    >
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        value={draft}
        placeholder={placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
        maxLength={5}
        onChange={(e) => setDraft(e.target.value.replace(/[^\d:.]/g, ""))}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          commitDraft();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commitDraft();
          }
        }}
        className={cn(
          "min-w-0 flex-1 bg-transparent text-sm tabular-nums text-foreground outline-none placeholder:text-muted-foreground",
          inputClassName,
        )}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" aria-label="Pick time" className="group -mr-1 p-1" disabled={disabled}>
            <Clock
              className={cn(
                "h-4 w-4 transition-colors",
                open ? "text-accent" : "text-muted-foreground group-hover:text-accent",
              )}
            />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          side="bottom"
          className="w-auto rounded-xl border-border bg-popover p-2"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <div className="flex gap-1">
            {[
              { label: "Hour", ref: hourColumn, options: HOURS, selected: hour, pick: pickHour },
              { label: "Min", ref: minuteColumn, options: minutes, selected: minute, pick: pickMinute },
            ].map((col) => (
              <div key={col.label} className="flex flex-col items-center">
                <span className="pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {col.label}
                </span>
                <div
                  ref={col.ref}
                  {...keepScroll}
                  className="relative flex max-h-56 flex-col gap-0.5 overflow-y-auto overscroll-contain pr-1"
                >
                  {col.options.map((n) => (
                    <button
                      key={n}
                      type="button"
                      data-selected={col.selected === n}
                      onClick={() => col.pick(n)}
                      className={itemCls(col.selected === n)}
                    >
                      {pad(n)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
