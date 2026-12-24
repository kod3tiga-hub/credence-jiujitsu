import { useEffect, useMemo, useState } from "react";
import { TrialWhatsAppLine } from "@/components/shared/TrialWhatsAppLine";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { addDays, format, isSameDay, startOfDay } from "date-fns";
import { ArrowRight, Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuthContext } from "@/contexts/AuthContext";
import { useCoaches } from "@/hooks/useContent";
import { getClassPath } from "@/lib/classPath";
import { cn } from "@/lib/utils";
import type { SpecialClassSession } from "@/services/specialClasses/specialClassQueries";
import { SpecialDayBadge } from "@/components/schedule/DaySelector";
import { useViewSpecialClass } from "@/hooks/useViewSpecialClass";
import {
  LIVE_KEY, LIVE_QUERY, fetchScheduleOverrides, fetchScheduleSlots, fetchSpecialLookup,
  isSlotPassed, slotCoaches, slotsForDate, type ScheduleSlot,
} from "@/services/schedule/publicSchedule";
import { mobileSectionId } from "@/lib/scrollToSection";
import { classJoinLabel, classJoinRuleOf } from "@/lib/classEligibility";
import { ANGLE_CLIP, MobileChip, MobileHeading, MobileLoginPrompt, MobilePlainHero } from "../mobileUi";
import { CLASS_CATEGORY_LABELS, classCategoryOf, classColorOf, presentCategories } from "../classMeta";

/** Days shown at once in the strip - five fit a phone without scrolling sideways. */
const STRIP_DAYS = 5;
const SPECIAL_COLOR = "#f97316";
const NO_SLOTS: ScheduleSlot[] = [];
const NO_OVERRIDES: any[] = [];
const NO_SPECIALS = new Map<string, SpecialClassSession>();

type Row = {
  key: string;
  slot: ScheduleSlot;
  special?: SpecialClassSession;
  name: string;
  time: string;
  end: string;
  coaches: string;
  color: string;
  beginner: boolean;
  /** Who can join, from the class settings ("Ages 6–15 · Girls only"); null = no limit. */
  joinLabel: string | null;
  done: boolean;
};

const isBeginner = (slot: ScheduleSlot) => String(slot.class?.skill_level || "").toLowerCase() === "beginner";

/**
 * The homepage's mini version of it. The same board, capped at a few sessions, under
 * the section's own heading, with a link through to the full timetable.
 */
export function ScheduleSectionMobile({
  heading,
  headingAccent,
  ctaText,
  ctaUrl,
}: {
  heading: string;
  headingAccent: string;
  ctaText: string;
  ctaUrl: string;
}) {
  return (
    <section id={mobileSectionId("schedule")} className="scroll-mt-20 bg-background pt-16 text-white lg:hidden">
      <MobileHeading text={heading} accent={headingAccent} className="mb-6 px-5" />
      <ScheduleBoard maxRows={SECTION_MAX_ROWS} fullScheduleUrl={ctaUrl} />
      <div className="px-5 pb-16 pt-2">
        <Link to={ctaUrl} className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-bold uppercase tracking-[0.1em] text-white">
          {ctaText}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </section>
  );
}

/** Sessions the homepage shows for a day before "+N more on the full schedule". */
const SECTION_MAX_ROWS = 6;

/**
 * `/schedule` below `lg`: a five-day strip with a dot per session, filter chips, the
 * day's sessions as a list (sessions already under way fold into "N earlier today"), and
 * a bottom sheet per session. Reads the same live queries as the desktop page, so the
 * page's realtime channel refreshes both.
 */
export default function ScheduleMobile({ hero }: { hero: { heading_1?: string; heading_2?: string; subtitle?: string } }) {
  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <MobilePlainHero heading={hero.heading_1} accent={hero.heading_2} subtitle={hero.subtitle} />
      <section className="bg-background pb-10">
        <ScheduleBoard stickyDayBar />
        <p className="mt-8 text-center text-[13px] text-white/50">*Schedule subject to change.</p>
      </section>
    </div>
  );
}

/** Strip + chips + the day's list + the session sheet. */
function ScheduleBoard({
  stickyDayBar = false,
  maxRows,
  fullScheduleUrl = "/schedule",
}: {
  stickyDayBar?: boolean;
  maxRows?: number;
  fullScheduleUrl?: string;
}) {
  const { user } = useAuthContext();
  const today = startOfDay(new Date());
  const [stripStart, setStripStart] = useState(today);
  const [selected, setSelected] = useState(today);
  const [chip, setChip] = useState("all");
  const [calendarOpen, setCalendarOpen] = useState(false);
  // "N earlier today" starts open; the header still folds it.
  const [doneOpen, setDoneOpen] = useState(true);
  const [sheet, setSheet] = useState<Row | null>(null);

  const days = Array.from({ length: STRIP_DAYS }, (_, i) => addDays(stripStart, i));
  const from = format(stripStart, "yyyy-MM-dd");
  const to = format(addDays(stripStart, STRIP_DAYS - 1), "yyyy-MM-dd");

  const { data: scheduleData } = useQuery({ queryKey: [...LIVE_KEY, "slots"], queryFn: fetchScheduleSlots, ...LIVE_QUERY });
  const slots = scheduleData?.slots ?? NO_SLOTS;
  const { data: overrides = NO_OVERRIDES } = useQuery({
    queryKey: [...LIVE_KEY, "overrides", from, to],
    queryFn: () => fetchScheduleOverrides(from, to),
    ...LIVE_QUERY,
  });
  const { data: specials = NO_SPECIALS } = useQuery({
    queryKey: [...LIVE_KEY, "special-classes", from, to],
    queryFn: () => fetchSpecialLookup(from, to),
    ...LIVE_QUERY,
  });
  // Days that hold a special class - the day strip marks them.
  const specialDates = useMemo(
    () => new Set(Array.from(specials.values(), (s) => s.sessionDate.slice(0, 10))),
    [specials],
  );
  const { data: activeCoaches } = useCoaches();
  const coachMap = useMemo(() => new Map((activeCoaches ?? []).map((c) => [c.id, c.full_name])), [activeCoaches]);

  const rowsFor = (day: Date): Row[] => {
    const dateStr = format(day, "yyyy-MM-dd");
    return slotsForDate(slots, overrides, day.getDay(), dateStr).map((slot) => {
      const special = specials.get(`${slot.id}|${dateStr}`);
      const coachNames = special?.coachName
        ? [special.coachName]
        : slotCoaches(slot, coachMap).map((c) => c.name);
      return {
        key: `${slot.id}|${dateStr}`,
        slot,
        special,
        name: special?.title || slot.class?.name || "Class",
        time: slot.start_time.slice(0, 5),
        end: slot.end_time.slice(0, 5),
        coaches: coachNames.join(" · "),
        color: special ? SPECIAL_COLOR : classColorOf(slot.class || {}),
        beginner: isBeginner(slot),
        joinLabel: classJoinLabel(classJoinRuleOf(slot.class)),
        done: isSlotPassed(slot.start_time, day),
      };
    });
  };

  const dayRows = rowsFor(selected);
  // The chips follow the selected day: only what actually runs that day is offered.
  const categories = presentCategories(dayRows.map((r) => r.slot.class || {}));
  const categorySwatch = (cat: string) => dayRows.find((r) => classCategoryOf(r.slot.class || {}) === cat)?.color;
  const hasBeginner = dayRows.some((r) => r.beginner);
  const hasSpecial = dayRows.some((r) => !!r.special);
  const chipAvailable =
    chip === "all" || (chip === "special" ? hasSpecial : chip === "beginner" ? hasBeginner : categories.includes(chip));
  const matches = (row: Row) =>
    chip === "all" ||
    (chip === "special" ? !!row.special : chip === "beginner" ? row.beginner : classCategoryOf(row.slot.class || {}) === chip);

  const filtered = dayRows.filter(matches);
  const allUpcoming = filtered.filter((r) => !r.done);
  const upcoming = maxRows ? allUpcoming.slice(0, maxRows) : allUpcoming;
  const hiddenCount = allUpcoming.length - upcoming.length;
  const earlier = filtered.filter((r) => r.done);
  // "Up next" is today's next session only; on a later day every session is still ahead.
  const nextKey = isSameDay(selected, today) ? dayRows.find((r) => !r.done)?.key : undefined;
  // "Beginner-friendly" only means something when the day is not all beginner classes.
  const allBeginner = dayRows.length > 0 && dayRows.every((r) => r.beginner);

  const moveStrip = (direction: 1 | -1) => {
    let next = addDays(stripStart, direction * STRIP_DAYS);
    if (next < today) next = today;
    setStripStart(next);
    const last = addDays(next, STRIP_DAYS - 1);
    if (selected < next || selected > last) setSelected(next);
  };

  useEffect(() => setDoneOpen(true), [selected]);
  // A chip for something that does not run on the newly picked day falls back to All.
  useEffect(() => {
    if (!chipAvailable) setChip("all");
  }, [chipAvailable]);

  // The sheet owns the screen while it is open.
  useEffect(() => {
    if (!sheet) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheet(null);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [sheet]);

  const selectedLabel = `${isSameDay(selected, today) ? "Today" : format(selected, "EEE")}, ${format(selected, "MMM d")}`;

  return (
    <>
        <div className="flex items-center justify-between gap-2.5 px-5 pb-3">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => moveStrip(-1)}
              disabled={stripStart <= today}
              aria-label="Previous days"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-white transition-transform active:scale-90 disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[104px] text-center text-[13px] font-medium tabular-nums text-neutral-200">
              {format(days[0], "MMM d")} – {format(days[STRIP_DAYS - 1], "MMM d")}
            </span>
            <button
              type="button"
              onClick={() => moveStrip(1)}
              aria-label="Next days"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-white transition-transform active:scale-90"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Pick a date"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#333] text-accent transition-transform active:scale-[0.92]"
              >
                <CalendarIcon className="h-[18px] w-[18px]" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="z-[60] w-auto p-0" align="end" sideOffset={8}>
              <CalendarPicker
                mode="single"
                selected={selected}
                onSelect={(date) => {
                  if (date) {
                    const d = startOfDay(date);
                    setSelected(d);
                    setStripStart(d);
                  }
                  setCalendarOpen(false);
                }}
                disabled={{ before: today }}
                initialFocus
                className="pointer-events-auto p-3"
              />
            </PopoverContent>
          </Popover>
        </div>

        <div className="grid grid-cols-5 gap-2 px-4">
          {days.map((day) => {
            const on = isSameDay(day, selected);
            const isToday = isSameDay(day, today);
            const dots = rowsFor(day).slice(0, 4);
            const hasSpecial = specialDates.has(format(day, "yyyy-MM-dd"));
            return (
              <button
                key={day.toISOString()}
                type="button"
                onClick={() => setSelected(day)}
                aria-pressed={on}
                // Starts with the visible "WED 4", so a voice user can say what they see.
                aria-label={`${format(day, "EEE d")}, ${format(day, "EEEE, MMMM d")}`}
                className={cn(
                  "relative flex h-[58px] flex-col items-center justify-center gap-1 rounded-[14px] border transition-[background-color,color,border-color,transform] duration-200 active:scale-[0.92]",
                  on ? "border-accent bg-accent text-background" : "border-[#262626] bg-[#121212] text-white",
                )}
              >
                {hasSpecial && <SpecialDayBadge className="h-5 w-5 sm:h-5 sm:w-5" />}
                <span className="flex h-3 items-center justify-center">
                  {isToday ? (
                    <span className={cn("h-1.5 w-1.5 rounded-full", on ? "bg-background" : "bg-accent")} />
                  ) : (
                    <span className={cn("text-[11px] font-medium uppercase tracking-[0.08em]", on ? "text-background/70" : "text-[#b3b3b3]")}>
                      {format(day, "EEE")}
                    </span>
                  )}
                </span>
                {/* A flex column drops this space visually; it keeps "WED 4" two words for the label check. */}
                {" "}
                <span className="text-[21px] font-semibold leading-none tabular-nums">{format(day, "d")}</span>
                <span className="flex h-1 gap-[3px]" aria-hidden="true">
                  {dots.map((row) => (
                    <span
                      key={row.key}
                      className="h-1 w-1 rounded-full"
                      style={{ backgroundColor: on ? "rgba(10,10,10,.55)" : row.color }}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        <div className="scrollbar-hide flex gap-2 overflow-x-auto px-4 pb-1 pt-3.5">
          <MobileChip on={chip === "all"} onClick={() => setChip("all")}>
            All
          </MobileChip>
          {categories.map((cat) => (
            <MobileChip key={cat} on={chip === cat} onClick={() => setChip(cat)} swatch={categorySwatch(cat)}>
              {CLASS_CATEGORY_LABELS[cat]}
            </MobileChip>
          ))}
          {hasSpecial ? (
            <MobileChip on={chip === "special"} onClick={() => setChip("special")} swatch={SPECIAL_COLOR}>
              Special Class
            </MobileChip>
          ) : null}
          {hasBeginner ? (
            <MobileChip on={chip === "beginner"} onClick={() => setChip("beginner")}>
              Beginner-friendly
            </MobileChip>
          ) : null}
        </div>

        <div className={cn(stickyDayBar && "sticky top-[68px] z-[4]", "mt-1.5 flex items-center justify-between gap-2.5 border-b border-[#1f1f1f] bg-[rgba(10,10,10,0.94)] px-5 py-2.5 backdrop-blur-md")}>
          <span className="text-[13px] font-semibold text-white">{selectedLabel}</span>
          <span className="text-[13px] text-[#a6a6a6]">
            {dayRows.length} {dayRows.length === 1 ? "class" : "classes"}
          </span>
        </div>

        <div className="flex flex-col gap-2 px-4 pt-3">
          {upcoming.map((row) => (
            <button
              key={row.key}
              type="button"
              onClick={() => setSheet(row)}
              className="relative grid w-full grid-cols-[62px_minmax(0,1fr)_20px] items-center gap-3 overflow-hidden rounded-[14px] border border-[#262626] bg-[#121212] py-3.5 pl-[18px] pr-3 text-left text-white transition-[transform,background-color] duration-150 active:scale-[0.98] active:bg-[#171717]"
            >
              <span className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: row.color }} aria-hidden="true" />
              <span className="text-base font-bold leading-none tabular-nums tracking-[-0.01em]">{row.time}</span>
              <span className="min-w-0">
                <span className="block truncate text-base font-semibold leading-tight">{row.name}</span>
                <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {row.coaches ? <span className="text-[13px] text-[#b3b3b3]">{row.coaches}</span> : null}
                  {row.joinLabel ? <span className="text-[13px] text-[#8a8a8a]">{row.joinLabel}</span> : null}
                  {row.special ? (
                    <span className="rounded-full bg-[#f97316]/15 px-[7px] py-0.5 text-[11px] font-semibold tracking-[0.04em] text-[#fdba74]">
                      {row.special.label}
                    </span>
                  ) : null}
                  {row.beginner && !allBeginner ? (
                    <span className="rounded-full bg-accent/[0.14] px-[7px] py-0.5 text-[11px] font-semibold tracking-[0.04em] text-[hsl(138_18%_72%)]">
                      Beginner-friendly
                    </span>
                  ) : null}
                  {row.key === nextKey ? (
                    <span className="rounded-full border border-white/20 px-[7px] py-0.5 text-[11px] font-semibold tracking-[0.04em] text-white">
                      Up next
                    </span>
                  ) : null}
                </span>
              </span>
              <ChevronRight className="h-[18px] w-[18px] text-[#6b6b6b]" />
            </button>
          ))}

          {hiddenCount > 0 ? (
            <Link
              to={fullScheduleUrl}
              className="flex items-center justify-center gap-2 rounded-[14px] border border-dashed border-[#333] p-4 text-[13px] font-semibold text-white/70 active:text-accent"
            >
              +{hiddenCount} more {hiddenCount === 1 ? "class" : "classes"} on the full schedule
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : null}

          {dayRows.length > 0 && filtered.length > 0 && allUpcoming.length === 0 ? (
            <div className="rounded-[14px] border border-dashed border-[#333] px-4 py-6 text-center">
              <p className="text-[13px] text-neutral-300">No more classes today.</p>
              <button
                type="button"
                onClick={() => {
                  const tomorrow = addDays(selected, 1);
                  if (tomorrow > addDays(stripStart, STRIP_DAYS - 1)) setStripStart(tomorrow);
                  setSelected(tomorrow);
                }}
                className="mt-1.5 min-h-[44px] text-[13px] font-semibold text-accent"
              >
                See tomorrow
              </button>
            </div>
          ) : null}

          {dayRows.length === 0 ? (
            <div className="rounded-[14px] border border-dashed border-[#333] px-4 py-7 text-center">
              <p className="text-[13px] text-neutral-300">No classes scheduled for this date.</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-[14px] border border-dashed border-[#333] px-4 py-7 text-center">
              <p className="text-[13px] text-neutral-300">No classes match this filter on this day.</p>
              <button type="button" onClick={() => setChip("all")} className="mt-1.5 min-h-[44px] text-[13px] font-semibold text-accent">
                Show all classes
              </button>
            </div>
          ) : null}
        </div>

        {earlier.length > 0 ? (
          <div className="mx-4 mt-2 overflow-hidden rounded-[14px] border border-[#262626]">
            <button
              type="button"
              onClick={() => setDoneOpen((v) => !v)}
              aria-expanded={doneOpen}
              className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 text-[13px] font-medium text-[#b3b3b3] active:bg-white/[0.03]"
            >
              {earlier.length} earlier today
              <ChevronRight
                className={cn("h-4 w-4 transition-transform duration-300", doneOpen ? "-rotate-90" : "rotate-90")}
                strokeWidth={2.2}
              />
            </button>
            <div
              className="grid transition-[grid-template-rows] duration-380 ease-sheet"
              style={{ gridTemplateRows: doneOpen ? "1fr" : "0fr" }}
            >
              <div className="overflow-hidden">
                {earlier.map((row) => (
                  <div
                    key={row.key}
                    className="grid grid-cols-[62px_minmax(0,1fr)] items-center gap-3 border-t border-[#1f1f1f] py-3 pl-[18px] pr-4 text-[#8a8a8a]"
                  >
                    <span className="text-[13px] font-semibold tabular-nums">{row.time}</span>
                    <span className="text-[13px]">
                      {row.name}
                      {row.coaches ? ` · ${row.coaches}` : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

      <ScheduleSheet row={sheet} date={selected} signedIn={!!user} onClose={() => setSheet(null)} />
    </>
  );
}

function ScheduleSheet({ row, date, signedIn, onClose }: { row: Row | null; date: Date; signedIn: boolean; onClose: () => void }) {
  // Keep the last row while the sheet slides away, so its content does not blank mid-animation.
  const [shown, setShown] = useState<Row | null>(row);
  useEffect(() => {
    if (row) setShown(row);
  }, [row]);
  const open = !!row;
  const r = shown;
  // A special class opens the homepage Special Classes section, like the announcement bar.
  const { go: viewSpecialClass } = useViewSpecialClass();
  const openSpecial = () => {
    onClose();
    viewSpecialClass();
  };
  const classPath = r?.special?.classSlug
    ? getClassPath(r.special.classSlug)
    : r?.slot.class_id
      ? getClassPath(r.slot.class_id)
      : null;
  const description = r?.special?.description || r?.slot.class?.description || "";

  return (
    <>
      <div
        onClick={onClose}
        className={cn("fixed inset-0 z-[78] bg-black/60 transition-opacity duration-300", open ? "opacity-100" : "pointer-events-none opacity-0")}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-hidden={!open}
        aria-label={r?.name || "Class"}
        className={cn(
          "fixed inset-x-0 bottom-0 z-[79] flex max-h-[86vh] flex-col overflow-hidden rounded-t-3xl border-t border-[#333] bg-[#121212] text-white transition-transform duration-400 ease-sheet",
          open ? "translate-y-0" : "translate-y-[105%]",
        )}
      >
        {r ? (
          <>
            <span className="absolute inset-x-0 top-0 h-[3px]" style={{ backgroundColor: r.color }} aria-hidden="true" />
            <div className="flex justify-center pb-1 pt-2.5" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-[#444]" />
            </div>
            <div className="scrollbar-hide overflow-y-auto px-5 pb-4 pt-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[#a6a6a6]">
                    {format(date, "EEEE, MMM d")} · {r.time} – {r.end}
                  </p>
                  {r.special ? (
                    <button type="button" onClick={openSpecial} className="mt-1.5 inline-flex items-center gap-2 text-left text-white active:opacity-70">
                      <span className="text-[28px] font-bold leading-[1.1]">{r.name}</span>
                      <ChevronRight className="h-[18px] w-[18px] text-[#fdba74]" strokeWidth={2.2} />
                    </button>
                  ) : classPath ? (
                    <Link to={classPath} onClick={onClose} className="mt-1.5 inline-flex items-center gap-2 text-white active:opacity-70">
                      <span className="text-[28px] font-bold leading-[1.1]">{r.name}</span>
                      <ChevronRight className="h-[18px] w-[18px] text-accent" strokeWidth={2.2} />
                    </Link>
                  ) : (
                    <p className="mt-1.5 text-[28px] font-bold leading-[1.1]">{r.name}</p>
                  )}
                  {r.coaches ? <p className="mt-1.5 text-[15px] text-neutral-300">Coach {r.coaches}</p> : null}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#333] text-white transition-transform active:scale-90"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {description ? <p className="mt-4 text-base leading-[1.55] text-white/[0.82]">{description}</p> : null}
              {r.special ? (
                <button
                  type="button"
                  onClick={openSpecial}
                  className="mt-4 inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.1em] text-[#fdba74] active:opacity-70"
                >
                  View special class
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : null}
            </div>
            <div className="flex flex-col gap-3 border-t border-[#262626] px-4 pb-[calc(env(safe-area-inset-bottom)+28px)] pt-4">
              {signedIn ? (
                <Link
                  to="/user/book-class"
                  onClick={onClose}
                  className={cn(
                    "flex h-[52px] items-center justify-center gap-2 bg-accent text-[13px] font-bold uppercase tracking-[0.12em] text-background transition-transform active:scale-[0.97]",
                    ANGLE_CLIP,
                  )}
                >
                  Book this class
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <>
                  <Link
                    to={r.slot.class_id ? `/register?program=${r.slot.class_id}` : "/register"}
                    onClick={onClose}
                    className={cn(
                      "flex h-[52px] items-center justify-center gap-2 bg-accent text-[13px] font-bold uppercase tracking-[0.12em] text-background transition-transform active:scale-[0.97]",
                      ANGLE_CLIP,
                    )}
                  >
                    Join
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <TrialWhatsAppLine />
                  <MobileLoginPrompt onClick={onClose} action="Log in to book" />
                </>
              )}
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
