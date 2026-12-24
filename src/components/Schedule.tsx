import { DesktopCopy, PhoneCopy } from "@/components/mobile/mobileUi";
import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { addDays, format, isSameDay, startOfDay } from "date-fns";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import ScrollReveal from "./shared/ScrollReveal";
import SectionEyebrow from "./shared/SectionEyebrow";
import SectionLink from "./shared/SectionLink";
import { SECTION_ITEM_LIMITS, SECTION_LINK_FALLBACKS } from "@/lib/homepageSectionFallbacks";
import { MaskedWords, RevealText } from "./shared/WelcomeTitle";
import DaySelector from "./schedule/DaySelector";
import ScheduleClassCard from "./schedule/ScheduleClassCard";
import ScheduleLegend from "./schedule/ScheduleLegend";
import { ScheduleSectionMobile } from "./mobile/pages/ScheduleMobile";
import { useCoaches, useHomepageSection } from "@/hooks/useContent";
import { useClassCapacityLimits } from "@/hooks/useClassCapacityLimits";
import { effectiveCapacity } from "@/lib/classCapacity";
import { resolveScheduleClassType } from "@/lib/scheduleClassColors";
import { SPECIAL_LEGEND_KEY } from "@/lib/specialClasses";
import type { SpecialClassSession } from "@/services/specialClasses/specialClassQueries";
import {
  LIVE_KEY, LIVE_QUERY, buildLegendEntries, fetchScheduleOverrides, fetchScheduleSlots, fetchSpecialLookup,
  isSlotPassed, slotCoaches, slotsForDate, type ScheduleSlot,
} from "@/services/schedule/publicSchedule";
import { KICKER_CLS } from "@/lib/typeStyles";
import { classJoinLabel, classJoinRuleOf } from "@/lib/classEligibility";

/**
 * Homepage schedule - a mini version of the public `/schedule` page's daily view:
 * the same week strip, class legend filter and class cards, over the same live data
 * (overrides and special classes included), capped at a handful of cards with a link
 * through to the full timetable.
 */

/** Days in the strip - one week, like `/schedule`. */
const STRIP_DAYS = 7;
/** Cards shown for the selected day before the "more on the full schedule" link. */
const MAX_CARDS = 6;


const NO_SLOTS: ScheduleSlot[] = [];
const NO_COUNTS: Record<string, number> = {};
const NO_OVERRIDES: any[] = [];
const NO_SPECIALS = new Map<string, SpecialClassSession>();
const NO_ACTION = () => {};

export default function Schedule() {
  // The editor previews a switched-off section too: hidden on the site, not in the preview.
  const isCmsPreview = useIsCmsPreview();
  const { data: sectionConfig, isLoading: isSectionLoading } = useHomepageSection("schedule");

  const [stripStart, setStripStart] = useState(() => startOfDay(new Date()));
  const [selectedDate, setSelectedDate] = useState(() => startOfDay(new Date()));
  const [activeLegendKey, setActiveLegendKey] = useState<string | null>(null);

  const days = useMemo(
    () => Array.from({ length: STRIP_DAYS }, (_, i) => addDays(stripStart, i)),
    [stripStart],
  );
  const canPageBack = stripStart > startOfDay(new Date());
  const pageStrip = (direction: 1 | -1) => {
    const today = startOfDay(new Date());
    let nextStart = addDays(stripStart, direction * STRIP_DAYS);
    if (nextStart < today) nextStart = today;
    setStripStart(nextStart);
    const nextEnd = addDays(nextStart, STRIP_DAYS - 1);
    if (selectedDate < nextStart || selectedDate > nextEnd) setSelectedDate(nextStart);
  };

  const from = format(stripStart, "yyyy-MM-dd");
  const to = format(addDays(stripStart, STRIP_DAYS - 1), "yyyy-MM-dd");

  // Same query keys as `/schedule`, so opening the full page reuses this data.
  const { data: scheduleData, isPending: scheduleLoading } = useQuery({
    queryKey: [...LIVE_KEY, "slots"],
    queryFn: fetchScheduleSlots,
    ...LIVE_QUERY,
  });
  const { data: overrides = NO_OVERRIDES } = useQuery({
    queryKey: [...LIVE_KEY, "overrides", from, to],
    queryFn: () => fetchScheduleOverrides(from, to),
    ...LIVE_QUERY,
  });
  const { data: specialLookup = NO_SPECIALS } = useQuery({
    queryKey: [...LIVE_KEY, "special-classes", from, to],
    queryFn: () => fetchSpecialLookup(from, to),
    ...LIVE_QUERY,
  });
  const slots = scheduleData?.slots ?? NO_SLOTS;
  const bookingCounts = scheduleData?.counts ?? NO_COUNTS;
  const countsLoaded = scheduleData?.countsLoaded ?? false;

  const capacityLimitsOn = useClassCapacityLimits();
  const { data: activeCoaches } = useCoaches();
  const coachMap = useMemo(
    () => new Map((activeCoaches ?? []).map((c) => [c.id, c.full_name])),
    [activeCoaches],
  );

  const slotsFor = useCallback(
    (day: Date) => slotsForDate(slots, overrides, day.getDay(), format(day, "yyyy-MM-dd")),
    [slots, overrides],
  );

  const countByDate = useMemo(() => {
    const map = new Map<string, number>();
    days.forEach((day) => map.set(format(day, "yyyy-MM-dd"), slotsFor(day).length));
    return map;
  }, [days, slotsFor]);

  // Days that hold a special class - the day strip marks them.
  const specialDates = useMemo(
    () => new Set(Array.from(specialLookup.values(), (s) => s.sessionDate.slice(0, 10))),
    [specialLookup],
  );

  const legendEntries = useMemo(
    () => buildLegendEntries(slots, specialLookup.size > 0),
    [slots, specialLookup],
  );

  if (isSectionLoading) {
    return <section className="min-h-[260px] bg-background animate-pulse" aria-hidden="true" />;
  }
  if (!sectionConfig) return null;
  if (sectionConfig.is_enabled === false && !isCmsPreview) return null;

  const badgeText = sectionConfig.badge_text;
  const heading = sectionConfig.heading;
  const headingAccent = sectionConfig.heading_accent;
  const subtitle = sectionConfig.subtitle;
  // Keep the heading→accent word stagger continuous across the two stacked lines.
  const headingWordCount = (typeof heading === "string" ? heading : "").trim().split(/\s+/).filter(Boolean).length;
  const ctaText = String(sectionConfig.cta_text || "").trim() || SECTION_LINK_FALLBACKS.schedule.cta_text;
  const ctaUrl = String(sectionConfig.cta_url || "").trim() || SECTION_LINK_FALLBACKS.schedule.cta_url;
  const noteText = sectionConfig.note_text;

  const selectedDateStr = format(selectedDate, "yyyy-MM-dd");
  const daySlots = slotsFor(selectedDate);
  const shownSlots = daySlots.slice(0, MAX_CARDS);
  const hiddenCount = daySlots.length - shownSlots.length;

  const spotsLeft = (slot: ScheduleSlot): number | null => {
    if (!countsLoaded || !slot.class) return null;
    const capacity = effectiveCapacity(slot.class.max_capacity, capacityLimitsOn);
    if (capacity === 0) return null;
    return Math.max(0, capacity - (bookingCounts[`${slot.id}|${selectedDateStr}`] || 0));
  };

  const renderCard = (slot: ScheduleSlot) => {
    const special = specialLookup.get(`${slot.id}|${selectedDateStr}`);
    const allCoaches = slotCoaches(slot, coachMap);
    const passed = isSlotPassed(slot.start_time, selectedDate);
    const matchesFilter =
      activeLegendKey === null
        ? true
        : special
          ? activeLegendKey === SPECIAL_LEGEND_KEY
          : activeLegendKey === slot.class_id;
    const left = spotsLeft(slot);

    return (
      <div
        key={slot.id}
        className={cn(
          "relative transition-opacity duration-200",
          passed ? "opacity-40" : !matchesFilter ? "opacity-20" : "opacity-100",
        )}
      >
        <ScheduleClassCard
          id={slot.id}
          name={slot.class?.name || "Class"}
          classType={resolveScheduleClassType({
            class_type: slot.class?.class_type,
            category: slot.class?.category,
            training_format: slot.training_format,
          })}
          trainingFormat={slot.training_format ?? null}
          cardDotColor={slot.class?.card_dot_color}
          cardBorderColor={slot.class?.card_border_color}
          skillLevel={slot.class?.skill_level}
          joinLabel={classJoinLabel(classJoinRuleOf(slot.class))}
          timeSlot={slot.start_time.slice(0, 5)}
          instructorName={allCoaches[0]?.name ?? "TBA"}
          spotsLeft={left}
          isFull={left === 0}
          isBooked={false}
          isLoading={false}
          onBook={NO_ACTION}
          onCancel={NO_ACTION}
          readOnly
          classId={slot.class_id}
          coachId={slot.coach_id}
          coaches={allCoaches.length > 0 ? allCoaches : undefined}
          isSpecial={!!special}
          specialLabel={special?.label}
          specialTitle={special?.title}
          specialCoach={special?.coachName}
        />
      </div>
    );
  };

  return (
    <>
    {/* Mobile design (below lg); the desktop section below only shows from lg. */}
    <PhoneCopy>
      <ScheduleSectionMobile
        heading={typeof heading === "string" ? heading : ""}
        headingAccent={typeof headingAccent === "string" ? headingAccent : ""}
        ctaText={ctaText}
        ctaUrl={ctaUrl}
      />
    </PhoneCopy>
    <DesktopCopy>
    <section id="schedule" className="bg-background section-padding-compact">
      <div className="container-custom">
        {/* Header - welcoming scroll-in: eyebrow draws, heading rises word-by-word, subtitle fades up */}
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-5 mb-8 border-b border-border/40 pb-6">
          <div>
            <SectionEyebrow animated className="mb-2.5" cmsField="badge_text">{badgeText}</SectionEyebrow>
            <h2 className="section-heading">
              <span className="block text-foreground">
                <MaskedWords text={typeof heading === "string" ? heading : ""} cmsField="heading" />
              </span>
              <span className="block text-accent">
                <MaskedWords
                  text={typeof headingAccent === "string" ? headingAccent : ""}
                  startIndex={headingWordCount}
                  cmsField="heading_accent"
                />
              </span>
            </h2>
          </div>

          <RevealText
            as="p"
            delay={0.4}
            className="text-[13px] leading-[1.65] text-foreground/70 max-w-[480px] md:text-right"
            data-cms-field="subtitle"
          >
            {subtitle}
          </RevealText>
        </div>

        <ScrollReveal delay={0.15}>
          {scheduleLoading ? (
            <div className="space-y-4" aria-hidden="true">
              <div className="h-[92px] rounded-xl bg-card/60 animate-pulse" />
              <div className="grid gap-3 lg:grid-cols-2">
                {[0, 1, 2, 3].map((i) => <div key={i} className="h-[112px] rounded-xl bg-card/60 animate-pulse" />)}
              </div>
            </div>
          ) : slots.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card/40 py-14 text-center">
              <p className="text-sm uppercase tracking-wider text-muted-foreground/70">No classes scheduled yet</p>
            </div>
          ) : (
            <>
              <DaySelector
                days={days}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                countByDate={countByDate}
                specialDates={specialDates}
                onPrevious={() => pageStrip(-1)}
                onNext={() => pageStrip(1)}
                canGoPrevious={canPageBack}
              />

              <ScheduleLegend
                entries={legendEntries}
                activeKey={activeLegendKey}
                onChange={setActiveLegendKey}
                // The filter chips wrap to four rows on a phone; the mini version keeps them to sm+.
                className="mt-5 hidden border-t border-border/50 pt-4 sm:flex"
              />

              <div className="mt-8">
                <div className="mb-5 flex items-end justify-between gap-4 border-b border-border pb-4">
                  <div>
                    <p className={cn(KICKER_CLS, "mb-1.5 text-accent")}>
                      {isSameDay(selectedDate, new Date()) ? "Today" : "Selected date"}
                    </p>
                    <p className="text-lg font-bold text-foreground md:text-xl">{format(selectedDate, "EEEE, MMMM d")}</p>
                  </div>
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {daySlots.length} {daySlots.length === 1 ? "class" : "classes"}
                  </span>
                </div>

                {daySlots.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-card/40 py-12 text-center">
                    <p className="text-sm uppercase tracking-wider text-muted-foreground/70">No classes scheduled for this date</p>
                  </div>
                ) : (
                  <div className="grid gap-3 lg:grid-cols-2">
                    {shownSlots.map(renderCard)}
                    {hiddenCount > 0 && (
                      <Link
                        to={ctaUrl}
                        className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card/40 p-5 text-sm font-semibold text-foreground/70 transition-colors hover:border-accent/50 hover:text-accent"
                      >
                        +{hiddenCount} more {hiddenCount === 1 ? "class" : "classes"} on the full schedule
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </ScrollReveal>

        <ScrollReveal delay={0.2}>
          <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <SectionLink to={ctaUrl}><span data-cms-field="cta_text">{ctaText}</span></SectionLink>
            <p className="text-xs text-muted-foreground italic" data-cms-field="note_text">
              {noteText}
            </p>
          </div>
        </ScrollReveal>
      </div>
    </section>
    </DesktopCopy>
    </>
  );
}
