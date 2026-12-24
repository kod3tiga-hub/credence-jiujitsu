import { Helmet } from "react-helmet-async";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import Footer from "@/components/Footer";
import { cn } from "@/lib/utils";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { useUserMembership, canBook } from "@/hooks/useMembership";
import { isVisitPass } from "@/lib/membershipStatus";
import { useCoaches, usePageSection } from "@/hooks/useContent";
import PageCtaBand from "@/components/shared/PageCtaBand";
import HeroPhoto from "@/components/shared/HeroPhoto";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { PAGE_CTA_DEFAULTS, resolveCtaImage } from "@/lib/pageCtaDefaults";
import { Calendar, AlertCircle } from "lucide-react";
import { PublicPageLoading } from "@/components/shared/PublicPageLoading";
import { Button } from "@/components/ui/button";
import { Calendar as CalendarPicker } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  startOfWeek, addWeeks, subWeeks, addDays,
  format, isSameDay, isBefore, startOfDay,
} from "date-fns";

import ViewToggle from "@/components/schedule/ViewToggle";
import WeekNavigator from "@/components/schedule/WeekNavigator";
import DaySelector from "@/components/schedule/DaySelector";
import ScheduleClassCard from "@/components/schedule/ScheduleClassCard";
import { useClassCapacityLimits } from "@/hooks/useClassCapacityLimits";
import { useLiveScheduleRefresh } from "@/hooks/useLiveSchedule";
import { effectiveCapacity } from "@/lib/classCapacity";
import { resolveScheduleClassType } from "@/lib/scheduleClassColors";
import { SPECIAL_LEGEND_KEY } from "@/lib/specialClasses";
import type { SpecialClassSession } from "@/services/specialClasses/specialClassQueries";
import {
  LIVE_KEY, LIVE_QUERY, buildLegendEntries, fetchScheduleOverrides, fetchScheduleSlots, fetchSpecialLookup,
  isSlotPassed, slotCoaches, slotsForDate, type ScheduleSlot,
} from "@/services/schedule/publicSchedule";
import ScheduleLegend from "@/components/schedule/ScheduleLegend";
import ScheduleMobile from "@/components/mobile/pages/ScheduleMobile";
import { MobileSwitch } from "@/components/mobile/mobileUi";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";
import { classJoinLabel, classJoinRuleOf } from "@/lib/classEligibility";
import { INERT } from "@/lib/inert";

interface Booking {
  id: string;
  class_id: string;
  schedule_id: string | null;
  booking_date: string;
  status: string;
}

type ViewMode = "daily" | "weekly";

const DAY_KEYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

function dateToDayOfWeek(date: Date): number {
  return date.getDay(); // 0=Sun, 1=Mon ... 6=Sat
}

/**
 * This page only serves the public, read-only `/schedule`: members book on the Book tab and cancel
 * or check in on My Schedule, both through memberBookingService. The card hides its action area
 * when `readOnly`. If the page is ever made interactive, wire it to `bookClassForMember` /
 * `cancelBookingForMember` so the capacity check and the 4-hour cutoff apply.
 */
const READ_ONLY_ACTION = () => {};

const NO_SLOTS: ScheduleSlot[] = [];
const NO_COUNTS: Record<string, number> = {};
const NO_OVERRIDES: any[] = [];
const NO_BOOKINGS: Booking[] = [];
const NO_SPECIALS = new Map<string, SpecialClassSession>();

/** Days in the daily view's strip - one week, as wide cards (no sideways scrolling). */
const DAILY_STRIP_DAYS = 7;

export default function SchedulePage({ readOnly = false }: { readOnly?: boolean }) {
  const { user, isCoach } = useAuthContext();
  const { data: membership } = useUserMembership();
  const { data: heroData } = usePageSection("schedule", "hero");
  const scheduleHero = { ...getSectionDefaults("schedule", "hero"), ...heroData };
  const { data: labelsData } = usePageSection("schedule", "labels");
  const scheduleLabels = { ...getSectionDefaults("schedule", "labels"), ...labelsData };
  const { data: ctaData } = usePageSection("schedule", "cta");
  const cta = { ...PAGE_CTA_DEFAULTS.schedule, ...ctaData };
  const ctaImage = resolveCtaImage(cta.image_url, scheduleHero.background_image_url);
  // The stored photo; HeroPhoto sizes it to the screen.
  const heroBg = String(scheduleHero.background_image_url || "").trim();

  const [view, setView] = useState<ViewMode>(() =>
    (localStorage.getItem("schedule-view") as ViewMode) || "daily"
  );
  const [weekStart, setWeekStart] = useState(() =>
    startOfWeek(new Date(), { weekStartsOn: 1 })
  );
  const [selectedDate, setSelectedDate] = useState(new Date());
  /** First day shown in the daily strip - re-anchored when picking a date via the calendar. */
  const [dayStripStart, setDayStripStart] = useState(() => startOfDay(new Date()));
  const [dayCalendarOpen, setDayCalendarOpen] = useState(false);
  /** Active legend filter (class_id or SPECIAL_LEGEND_KEY); dims non-matching cards. */
  const [activeLegendKey, setActiveLegendKey] = useState<string | null>(null);

  const upcomingDays = Array.from({ length: DAILY_STRIP_DAYS }, (_, i) => addDays(dayStripStart, i));
  // The strip pages a whole week at a time and never before today (the calendar picker
  // refuses past dates too). The selection follows when it would leave the strip.
  const canPageBack = dayStripStart > startOfDay(new Date());
  const pageDayStrip = (direction: 1 | -1) => {
    const today = startOfDay(new Date());
    let nextStart = addDays(dayStripStart, direction * DAILY_STRIP_DAYS);
    if (nextStart < today) nextStart = today;
    setDayStripStart(nextStart);
    const nextEnd = addDays(nextStart, DAILY_STRIP_DAYS - 1);
    if (selectedDate < nextStart || selectedDate > nextEnd) setSelectedDate(nextStart);
  };
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  // An active coach trains without a membership.
  const bookCheck = canBook(membership ?? null, { isCoach });

  const capacityLimitsOn = useClassCapacityLimits();

  const {
    data: scheduleData,
    isPending: loading,
    isError: scheduleFailed,
    refetch: refetchSchedule,
  } = useQuery({ queryKey: [...LIVE_KEY, "slots"], queryFn: fetchScheduleSlots, ...LIVE_QUERY });
  const slots = scheduleData?.slots ?? NO_SLOTS;
  const bookingCounts = scheduleData?.counts ?? NO_COUNTS;
  const bookingCountsLoaded = scheduleData?.countsLoaded ?? false;
  const scheduleError = scheduleFailed ? "Could not load the live schedule. Please try again." : null;

  // Daily view: the 14-day strip (re-anchored via the calendar). Weekly: the shown week.
  const overridesFrom = format(view === "daily" ? dayStripStart : weekStart, "yyyy-MM-dd");
  const overridesTo = format(view === "daily" ? addDays(dayStripStart, DAILY_STRIP_DAYS - 1) : addDays(weekStart, 6), "yyyy-MM-dd");
  const { data: overrides = NO_OVERRIDES } = useQuery({
    queryKey: [...LIVE_KEY, "overrides", overridesFrom, overridesTo],
    queryFn: () => fetchScheduleOverrides(overridesFrom, overridesTo),
    ...LIVE_QUERY,
  });

  /** `${schedule_id}|${date}` → the special class on that session */
  const { data: specialLookup = NO_SPECIALS } = useQuery({
    queryKey: [...LIVE_KEY, "special-classes", overridesFrom, overridesTo],
    queryFn: () => fetchSpecialLookup(overridesFrom, overridesTo),
    ...LIVE_QUERY,
  });

  const { data: bookings = NO_BOOKINGS } = useQuery({
    queryKey: [...LIVE_KEY, "my-bookings", user?.id],
    queryFn: async () => {
      const today = format(new Date(), "yyyy-MM-dd");
      const { data } = await supabase.from("bookings").select("id, class_id, schedule_id, booking_date, status")
        .eq("user_id", user!.id).eq("status", "confirmed").gte("booking_date", today);
      return ((data as any[]) || []) as Booking[];
    },
    enabled: !!user,
    ...LIVE_QUERY,
  });

  // Only monthly members may see who else is booked into a class.
  const { data: canViewBookers = false } = useQuery({
    queryKey: [...LIVE_KEY, "can-view-bookers", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("user_memberships")
        .select("id, membership_plans!inner(plan_type)")
        .eq("user_id", user!.id)
        .eq("membership_plans.plan_type", "monthly")
        .limit(1);
      return (data?.length ?? 0) > 0;
    },
    enabled: !!user,
    staleTime: 0,
  });

  /** UUID → full_name lookup for extra coaches - the shared public coaches query. */
  const { data: activeCoaches } = useCoaches();
  const coachMap = useMemo(
    () => new Map((activeCoaches ?? []).map((c) => [c.id, c.full_name])),
    [activeCoaches],
  );

  useEffect(() => { localStorage.setItem("schedule-view", view); }, [view]);

  // Realtime: any schedule, override, special class or booking change refreshes the page at once.
  useLiveScheduleRefresh();

  const bookingLookup = useMemo(() => {
    const map = new Map<string, Booking>();

    bookings.forEach((booking) => {
      if (booking.schedule_id) {
        map.set(`${booking.booking_date}|schedule|${booking.schedule_id}`, booking);
      }
      map.set(`${booking.booking_date}|class|${booking.class_id}`, booking);
    });

    return map;
  }, [bookings]);

  const getUserBooking = useCallback((slotId: string, classId: string, dateStr: string): Booking | undefined => {
    return (
      bookingLookup.get(`${dateStr}|schedule|${slotId}`) ||
      bookingLookup.get(`${dateStr}|class|${classId}`)
    );
  }, [bookingLookup]);

  // 0 = unlimited - for every class while capacity limits are switched off.
  const capacityOf = (slot: ScheduleSlot) => effectiveCapacity(slot.class?.max_capacity, capacityLimitsOn);

  const isFullCheck = (slot: ScheduleSlot, dateStr: string): boolean => {
    if (!bookingCountsLoaded) return false;
    if (!slot.class) return false;
    const capacity = capacityOf(slot);
    if (capacity === 0) return false;
    const key = `${slot.id}|${dateStr}`;
    return (bookingCounts[key] || 0) >= capacity;
  };

  const spotsLeft = (slot: ScheduleSlot, dateStr: string): number | null => {
    if (!bookingCountsLoaded) return null;
    if (!slot.class) return null;
    const capacity = capacityOf(slot);
    if (capacity === 0) return null;
    return Math.max(0, capacity - (bookingCounts[`${slot.id}|${dateStr}`] || 0));
  };

  /** Get slots for a specific day, applying overrides for a given date */
  const slotsForDayWithDate = useCallback(
    (dow: number, dateStr?: string) => slotsForDate(slots, overrides, dow, dateStr),
    [slots, overrides],
  );

  const selectedDow = dateToDayOfWeek(selectedDate);
  const selectedDateStr = format(selectedDate, "yyyy-MM-dd");
  const dailySlots = slotsForDayWithDate(selectedDow, selectedDateStr);

  // Class count per upcoming day - drives the DaySelector sub-labels (matches admin strip).
  const dailyCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    upcomingDays.forEach((day) => {
      const ds = format(day, "yyyy-MM-dd");
      map.set(ds, slotsForDayWithDate(dateToDayOfWeek(day), ds).length);
    });
    return map;
  }, [upcomingDays, slotsForDayWithDate]);

  // Days that hold a special class - the day strip marks them.
  const specialDates = useMemo(
    () => new Set(Array.from(specialLookup.values(), (s) => s.sessionDate.slice(0, 10))),
    [specialLookup],
  );

  const isPassUsedUp = isVisitPass(membership?.plan) && (membership?.bookings_remaining ?? 0) <= 0;

  // Legend from the classes actually in the schedule (keyed by class_id).
  const legendEntries = useMemo(
    () => buildLegendEntries(slots, specialLookup.size > 0),
    [slots, specialLookup],
  );

  // Time-aligned weekly grid model: one virtual row per distinct start time across
  // the visible week, so the same hour lines up horizontally across all 7 days
  // (days without a class at that hour render a blank cell). See weekly view below.
  const weekGrid = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const today = startOfDay(new Date());
    const columns = days.map((day) => {
      const dow = dateToDayOfWeek(day);
      const dateStr = format(day, "yyyy-MM-dd");
      const byTime = new Map<string, ScheduleSlot[]>();
      for (const s of slotsForDayWithDate(dow, dateStr)) {
        const key = s.start_time.slice(0, 5);
        const arr = byTime.get(key);
        if (arr) arr.push(s);
        else byTime.set(key, [s]);
      }
      return {
        day,
        dateStr,
        isToday: isSameDay(day, new Date()),
        isPast: isBefore(startOfDay(day), today),
        byTime,
      };
    });
    const times = Array.from(
      new Set(columns.flatMap((c) => Array.from(c.byTime.keys())))
    ).sort();
    return { columns, times };
  }, [weekStart, slotsForDayWithDate]);

  const renderSlotCard = useCallback((slot: ScheduleSlot, dateStr: string) => {
    // A modified override keeps the slot's own id here, so one key covers both.
    const special = specialLookup.get(`${slot.id}|${dateStr}`);

    const slotClass =
      slot.class ||
      ({
        id: slot.class_id,
        name: "Class",
        class_type: "unknown",
        category: null,
        max_capacity: null,
        description: null,
        skill_level: null,
        card_dot_color: null,
        card_border_color: null,
      } as ScheduleSlot["class"]);
    const booking = getUserBooking(slot.id, slot.class_id, dateStr);
    const passUsedUp = user && isPassUsedUp && !booking;

    const classCategory = slotClass.category;
    const membershipRequired = !!user && !bookCheck.allowed;
    const categoryBlocked =
      !!user &&
      bookCheck.allowed &&
      !!classCategory &&
      classCategory !== "open" &&
      !!membership?.category &&
      membership.category !== classCategory;

    const blockedLabel = classCategory === "adults" ? "Adults Only" : classCategory === "kids" ? "Kids Only" : "Restricted";

    const timeDisplay = slot.start_time.slice(0, 5);
    const allCoaches = slotCoaches(slot, coachMap);
    const instructorName = allCoaches.length > 0 ? allCoaches[0].name : "TBA";

    const dateObj = new Date(dateStr + "T00:00:00");
    const passed = isSlotPassed(slot.start_time, dateObj);

    // Legend filter: dim cards that don't match the active category. A special class
    // only matches the Special Class entry; everything else matches by class_id.
    const matchesFilter =
      activeLegendKey === null
        ? true
        : special
          ? activeLegendKey === SPECIAL_LEGEND_KEY
          : activeLegendKey === slot.class_id;

    return (
      <div
        key={slot.id}
        className={cn(
          "relative transition-opacity duration-200",
          passed ? "opacity-40 pointer-events-none" : !matchesFilter ? "opacity-20" : "opacity-100"
        )}
        // A session that has started is shown dimmed and cannot be clicked; inert also keeps the
        // keyboard out and tells checkers its faded text is inactive (axe color-contrast).
        {...(passed ? INERT : {})}
      >
        <ScheduleClassCard
          id={slot.id}
          name={slotClass.name || "Class"}
          classType={resolveScheduleClassType({
            class_type: slotClass.class_type,
            category: slotClass.category,
            training_format: slot.training_format,
          })}
          trainingFormat={slot.training_format ?? null}
          cardDotColor={slotClass.card_dot_color}
          cardBorderColor={slotClass.card_border_color}
          skillLevel={slotClass.skill_level}
          joinLabel={classJoinLabel(classJoinRuleOf(slotClass))}
          timeSlot={timeDisplay}
          instructorName={instructorName}
          spotsLeft={spotsLeft(slot, dateStr)}
          isFull={isFullCheck(slot, dateStr) || !!passUsedUp}
          isBooked={!!booking}
          bookingId={booking?.id}
          isLoading={false}
          onBook={READ_ONLY_ACTION}
          onCancel={READ_ONLY_ACTION}
          compact={view === "weekly"}
          bookingDate={dateStr}
          actionState={membershipRequired ? "membership_required" : categoryBlocked ? "category_blocked" : undefined}
          blockedLabel={blockedLabel}
          membershipRequiredHref="/pricing"
          readOnly={readOnly}
          classId={slot.class_id}
          coachId={slot.coach_id}
          coaches={allCoaches.length > 0 ? allCoaches : undefined}
          isSpecial={!!special}
          specialLabel={special?.label}
          specialTitle={special?.title}
          specialCoach={special?.coachName}
          bookedCount={bookingCounts[`${slot.id}|${dateStr}`] || 0}
          canViewBookers={canViewBookers}
        />
      </div>
    );
  }, [
    getUserBooking,
    user,
    isPassUsedUp,
    bookCheck.allowed,
    membership?.category,
    view,
    readOnly,
    coachMap,
    specialLookup,
    bookingCounts,
    activeLegendKey,
  ]);

  if (loading) {
    return <PublicPageLoading />;
  }

  if (scheduleError) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
        <AlertCircle className="h-10 w-10 text-destructive" />
        <p className="text-foreground/70">{scheduleError}</p>
        <Button onClick={() => void refetchSchedule()}>Try Again</Button>
      </div>
    );
  }

  const content = (
    <div>
      <Helmet>
        <title>Class Schedule | Credence Jiu Jitsu</title>
        <meta name="description" content="View and book Credence Jiu Jitsu classes — Adults Gi, No-Gi, Kids BJJ, and Open Mat. Check the weekly timetable and reserve your spot." />
        <meta property="og:title" content="Class Schedule | Credence Jiu Jitsu" />
        <meta property="og:description" content="View and book Credence Jiu Jitsu classes online. Adults Gi, No-Gi, Kids BJJ, and Open Mat." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/schedule" />
      </Helmet>
      {/* Hero - editorial full-bleed, bottom-anchored (matches class detail) */}
      <section
        data-cms-section="hero"
        className="relative flex min-h-[44vh] flex-col overflow-hidden bg-background"
      >
        {heroBg && (
          <div className="absolute inset-0">
            <HeroPhoto url={heroBg} desktopOnly={readOnly} className="h-full w-full object-cover bw-technical" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-background/30" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-background/80 to-transparent" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background/85 via-background/35 to-transparent" />

        <div className="container-custom relative z-10 flex flex-1 flex-col items-center justify-center py-20 text-center md:py-24">
          <h1 className={`text-5xl md:text-6xl ${PUBLIC_TYPE.pageTitle} font-black tracking-wider text-white`}>
            <span data-cms-section="hero" data-cms-field="heading_1" className="text-white">
              {scheduleHero.heading_1}
            </span>{" "}
            <span data-cms-section="hero" data-cms-field="heading_2" className="text-accent">
              {scheduleHero.heading_2}
            </span>
          </h1>
          {scheduleHero.subtitle && (
            <p
              data-cms-section="hero"
              data-cms-field="subtitle"
              className={`mt-5 max-w-3xl text-lg text-white/80 md:text-xl ${PUBLIC_TYPE.pageSubtitle}`}
            >
              {scheduleHero.subtitle}
            </p>
          )}
        </div>
      </section>
      <div className="bg-background pb-20 pt-10 md:pb-28 md:pt-12">
      <div className="container-custom">
        {!user && (
          <div className="mb-8 text-center" data-cms-section="labels">
            <Button asChild size="lg" className="rounded-xl bg-accent hover:bg-accent/90 text-accent-foreground">
              <Link to="/auth?returnTo=/user/schedule"><span data-cms-section="labels" data-cms-field="login_label">{scheduleLabels.login_label}</span></Link>
            </Button>
          </div>
        )}

        {!readOnly && user && !bookCheck.allowed && (
          <div className="mb-8 bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-amber-600">{bookCheck.reason}</p>
            </div>
            <Button asChild size="sm" className="rounded-xl bg-accent hover:bg-accent/90">
              <Link to={user ? "/user/membership" : "/pricing"}>View Plans</Link>
            </Button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-10">
          <ViewToggle view={view} onChange={setView} />
          {view === "weekly" ? (
            <WeekNavigator
              currentWeekStart={weekStart}
              onPrevWeek={() => setWeekStart(subWeeks(weekStart, 1))}
              onNextWeek={() => setWeekStart(addWeeks(weekStart, 1))}
              onWeekSelect={setWeekStart}
            />
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-3">
              {/* Calendar picker - jump to any date (re-anchors the day strip) */}
              <Popover open={dayCalendarOpen} onOpenChange={setDayCalendarOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="Pick a date"
                    title="Pick a date"
                    className="rounded-xl bg-card border border-border p-2 hover:border-accent/50 transition-colors"
                  >
                    <Calendar className="w-4 h-4 text-foreground" />
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0 z-[60]" align="end" sideOffset={8}>
                  <CalendarPicker
                    mode="single"
                    selected={selectedDate}
                    onSelect={(date) => {
                      if (date) {
                        setSelectedDate(date);
                        setDayStripStart(startOfDay(date));
                      }
                      setDayCalendarOpen(false);
                    }}
                    disabled={{ before: startOfDay(new Date()) }}
                    initialFocus
                    className="p-3 pointer-events-auto"
                  />
                </PopoverContent>
              </Popover>

              <div className="w-px h-5 bg-border" aria-hidden />

              <button
                type="button"
                onClick={() => {
                  const t = startOfDay(new Date());
                  setSelectedDate(t);
                  setDayStripStart(t);
                }}
                disabled={isSameDay(selectedDate, new Date()) && isSameDay(dayStripStart, startOfDay(new Date()))}
                title="Jump to today"
                className="rounded-xl bg-card border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-white hover:text-black hover:border-white transition-colors disabled:opacity-50 disabled:pointer-events-none"
              >
                Today
              </button>
            </div>
          )}
        </div>

        {/* Interactive legend - click a category to filter (dims non-matching classes). */}
        <ScheduleLegend
          entries={legendEntries}
          activeKey={activeLegendKey}
          onChange={setActiveLegendKey}
          className="mb-12 mt-2 border-t border-border/50 py-4"
        />

        {slots.length === 0 ? (
          <div className="text-center py-20">
            <Calendar className="w-16 h-16 mx-auto mb-4 text-muted-foreground opacity-50" />
            <p className="text-xl text-foreground/70">No classes scheduled yet.</p>
          </div>
        ) : view === "daily" ? (
          <div>
            <DaySelector
              days={upcomingDays}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              countByDate={dailyCountByDate}
              specialDates={specialDates}
              onPrevious={() => pageDayStrip(-1)}
              onNext={() => pageDayStrip(1)}
              canGoPrevious={canPageBack}
            />
            <div className="mt-10">
              <div className="mb-6 flex items-end justify-between gap-4 border-b border-border pb-4">
                <div>
                  <p className={cn(KICKER_CLS, "mb-1.5 text-accent")} data-cms-section="labels" data-cms-field="selected_date_label">{scheduleLabels.selected_date_label}</p>
                  <p className="text-xl font-bold text-foreground md:text-2xl">{format(selectedDate, "EEEE, MMMM d, yyyy")}</p>
                </div>
                <span className="shrink-0 text-sm text-foreground/70">
                  {dailySlots.length} {dailySlots.length === 1 ? "class" : "classes"}
                </span>
              </div>
              {dailySlots.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-card/40 py-16 text-center">
                  <p className="text-sm uppercase tracking-wider text-muted-foreground/70">No classes scheduled for this date</p>
                </div>
              ) : (
                <div className="grid gap-4">{dailySlots.map((slot) => renderSlotCard(slot, format(selectedDate, "yyyy-MM-dd")))}</div>
              )}
            </div>
          </div>
        ) : (
          <div>
            <div className="hidden lg:block overflow-x-auto">
              <div className="relative min-w-[1040px] pb-1">
                {/* Active-day column highlight band (continuous tint behind today's column).
                    Column width = (100% − 6×10px gap) / 7; offset by the day index. */}
                {(() => {
                  const todayIndex = weekGrid.columns.findIndex((c) => c.isToday);
                  if (todayIndex < 0) return null;
                  return (
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-y-0 z-0 rounded-xl bg-accent/[0.06] ring-1 ring-inset ring-accent/20"
                      style={{
                        left: `calc((100% - 60px) / 7 * ${todayIndex} + ${todayIndex * 10}px)`,
                        width: `calc((100% - 60px) / 7)`,
                      }}
                    />
                  );
                })()}

                <div
                  className="relative z-10 grid items-stretch gap-2.5"
                  style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}
                >
                  {weekGrid.columns.map((col) => (
                    <div
                      key={`head-${col.dateStr}`}
                      className={cn(
                        "rounded-xl border bg-card px-3 py-2 text-center transition-colors",
                        col.isPast
                          ? "border-white/5 opacity-50"
                          : col.isToday
                            ? "border-accent"
                            : "border-white/10"
                      )}
                    >
                      <span className={cn("block text-[11px] font-semibold uppercase tracking-wider leading-none", col.isPast ? "text-muted-foreground/50" : col.isToday ? "text-accent" : "text-foreground/70")}>{format(col.day, "EEE")}</span>
                      <span className={cn("mt-1 block text-2xl font-black leading-none", col.isPast ? "text-muted-foreground/40 line-through" : col.isToday ? "text-accent" : "text-foreground")}>{format(col.day, "d")}</span>
                    </div>
                  ))}

                  {/* One virtual row per start time - blanks keep every hour aligned across days */}
                  {weekGrid.times.flatMap((time) =>
                    weekGrid.columns.map((col) => {
                      const cellSlots = col.byTime.get(time);
                      return (
                        <div
                          key={`${col.dateStr}|${time}`}
                          className={cn("min-h-[48px]", col.isPast && "opacity-50 pointer-events-none")}
                        >
                          {cellSlots && (
                            <div className="space-y-1.5">
                              {cellSlots.map((slot) => renderSlotCard(slot, col.dateStr))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {weekGrid.times.length === 0 && (
                  <p className="py-12 text-center text-[11px] uppercase tracking-[0.18em] text-muted-foreground/50">No classes scheduled this week</p>
                )}
              </div>
            </div>
            <div className="lg:hidden space-y-5">
              {weekDays.map((day) => {
                const dow = dateToDayOfWeek(day);
                const daySlots = slotsForDayWithDate(dow, format(day, "yyyy-MM-dd"));
                const isToday = isSameDay(day, new Date());
                const isPast = isBefore(startOfDay(day), startOfDay(new Date()));
                return (
                  <div key={day.toISOString()} className={cn("rounded-xl border bg-card p-4 transition-all", isPast ? "border-white/5 opacity-50 pointer-events-none" : isToday ? "border-accent" : "border-white/10")}>
                    <div className={cn("flex items-baseline gap-2 mb-3 pb-2.5 border-b", isPast ? "border-white/5" : isToday ? "border-accent/30" : "border-white/10")}>
                      <span className={cn("text-base font-black uppercase tracking-wide", isPast ? "text-muted-foreground/40 line-through" : isToday ? "text-accent" : "text-foreground")}>{format(day, "EEEE")}</span>
                      <span className={cn("text-sm", isPast ? "text-muted-foreground/30" : isToday ? "text-accent/70" : "text-foreground/70")}>{format(day, "MMM d")}</span>
                      {isToday && <span className="ml-auto rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">Today</span>}
                      {isPast && <span className="ml-auto text-[10px] font-medium uppercase tracking-wider text-muted-foreground/50">Past</span>}
                    </div>
                    {daySlots.length === 0 ? <p className="text-sm text-foreground/70 py-4 text-center">No classes</p> : <div className="grid gap-3">{daySlots.map((slot) => renderSlotCard(slot, format(day, "yyyy-MM-dd")))}</div>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <p className="text-center text-sm text-foreground/70 mt-16">*Schedule subject to change.</p>
      </div>
      </div>
    </div>
  );

  // If readOnly (public page), always wrap with Footer
  if (readOnly) {
    return (
      <div className="min-h-screen bg-background">
        {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
        <MobileSwitch mobile={<ScheduleMobile hero={scheduleHero} />}>
          {content}
          <PageCtaBand cta={cta} kicker="Your first class is free" image={ctaImage} />
        </MobileSwitch>
        <Footer />
      </div>
    );
  }

  // If guest on member page (no user), wrap with Footer
  if (!user) {
    return (
      <div className="min-h-screen bg-background">
        {content}
        <Footer />
      </div>
    );
  }

  return content;
}
