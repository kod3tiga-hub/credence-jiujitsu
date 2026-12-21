import { useState, useCallback, useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { FAILURE_NEXT_STALE, showFailureToast } from "@/components/shared/failureToast";
import {
  fetchScheduleRows, fetchOverrideRows, fetchOneTimeSlotRows, fetchSpecialClassRows,
  fetchClassRows, fetchCoachRows,
} from "./scheduleData";
import { mapScheduleRow, mapOverrideRow } from "./scheduleMappers";
import type { SpecialClassRow } from "@/lib/specialClasses";
import type {
  ScheduleSlot, ScheduleOverride, ScheduleMode, WeekDate, ClassOption, CoachOption,
} from "./scheduleTypes";

const NO_OVERRIDES: ScheduleOverride[] = [];
const NO_SLOTS: ScheduleSlot[] = [];
const NO_SPECIALS: SpecialClassRow[] = [];

interface Params {
  mode: ScheduleMode;
  weekStart: Date;
  weekDates: WeekDate[];
  /** False skips every load (a viewer who may not edit the schedule). Default true. */
  enabled?: boolean;
}

/**
 * Owns all Schedule Manager server-state: recurring template slots (local state,
 * mutated optimistically by actions), classes/coaches lookups, and the per-week
 * overrides, one-time sessions and special classes React-Query caches.
 */
export function useScheduleManagerData({ mode, weekStart, weekDates, enabled = true }: Params) {
  const [recurringSlots, setRecurringSlots] = useState<ScheduleSlot[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [coaches, setCoaches] = useState<CoachOption[]>([]);

  const isWeekMode = mode === "week";
  const weekStartIso = format(weekStart, "yyyy-MM-dd");

  const loadTemplate = useCallback(async (coachList: CoachOption[]) => {
    const coachMap = new Map(coachList.map((c) => [c.id, c.full_name]));
    const { data, error } = await fetchScheduleRows();
    if (error) throw error;
    setRecurringSlots((data || []).map((s: any) => mapScheduleRow(s, coachMap)));
  }, []);

  /** Re-reads the template after a save. The grid already shows it, so a failure keeps it and says so. */
  const fetchSchedule = useCallback(
    async (coachList?: CoachOption[]) => {
      try {
        await loadTemplate(coachList || coaches);
      } catch (e) {
        console.error(e);
        showFailureToast({ title: "Couldn't refresh the schedule", error: e, next: FAILURE_NEXT_STALE });
      }
    },
    [coaches, loadTemplate],
  );

  // Initial load: coaches first so schedule rows resolve coach names immediately. A query, so a
  // failure is a load failure (the page shows the recovery box) and offline it waits for the connection. Read once per visit: the
  // template is local state from here on, changed by the page's own saves. The key is per hook
  // (Bookings' schedule editor uses this hook too): the load fills this instance's state.
  const instance = useId();
  const initialLoad = useQuery({
    queryKey: ["admin", "schedule-manager-load", instance],
    queryFn: async () => {
      const coachRes = await fetchCoachRows();
      if (coachRes.error) throw coachRes.error;
      const coachList = coachRes.data || [];
      const [classRes] = await Promise.all([fetchClassRows(), loadTemplate(coachList)]);
      if (classRes.error) throw classRes.error;
      setCoaches(coachList);
      setClasses(classRes.data || []);
      return true;
    },
    enabled,
    staleTime: Infinity,
    gcTime: 0,
  });
  const loading = !initialLoad.isSuccess && !initialLoad.isLoadingError;

  // Overrides, one-time sessions and special classes are pure server-state; React Query
  // caches each week separately so revisiting a previously-viewed week is instant.
  const fetchOverrides = useCallback(async (): Promise<ScheduleOverride[]> => {
    const dateFrom = weekDates[0]?.dateStr;
    const dateTo = weekDates[weekDates.length - 1]?.dateStr;
    if (!dateFrom || !dateTo) return [];

    const { data, error } = await fetchOverrideRows(dateFrom, dateTo);
    if (error) throw error;

    const coachMap = new Map(coaches.map((c) => [c.id, c.full_name]));
    return (data || []).map((o: any) => mapOverrideRow(o, coachMap));
  }, [weekDates, coaches]);

  const weekRange = useCallback((): [string, string] | null => {
    const dateFrom = weekDates[0]?.dateStr;
    const dateTo = weekDates[weekDates.length - 1]?.dateStr;
    return dateFrom && dateTo ? [dateFrom, dateTo] : null;
  }, [weekDates]);

  // A one-time session belongs to one date, so it is never part of the template -
  // only of the week being viewed.
  const fetchOneTimeSlots = useCallback(async (): Promise<ScheduleSlot[]> => {
    const range = weekRange();
    if (!range) return [];
    const { data, error } = await fetchOneTimeSlotRows(range[0], range[1]);
    if (error) throw error;
    const coachMap = new Map(coaches.map((c) => [c.id, c.full_name]));
    return (data || []).map((s: any) => mapScheduleRow(s, coachMap));
  }, [weekRange, coaches]);

  const fetchSpecials = useCallback(async (): Promise<SpecialClassRow[]> => {
    const range = weekRange();
    if (!range) return [];
    const { data, error } = await fetchSpecialClassRows(range[0], range[1]);
    if (error) throw error;
    return (data || []) as SpecialClassRow[];
  }, [weekRange]);

  const overridesQuery = useQuery({
    queryKey: ["admin", "schedule-overrides", weekStartIso],
    queryFn: fetchOverrides,
    enabled: enabled && isWeekMode,
    staleTime: 60_000,
  });

  const oneTimeSlotsQuery = useQuery({
    queryKey: ["admin", "schedule-one-time-slots", weekStartIso],
    queryFn: fetchOneTimeSlots,
    enabled: enabled && isWeekMode,
    staleTime: 60_000,
  });

  const specialClassesQuery = useQuery({
    queryKey: ["admin", "special-classes", weekStartIso],
    queryFn: fetchSpecials,
    enabled: enabled && isWeekMode,
    staleTime: 60_000,
  });
  const { data: overrides = NO_OVERRIDES } = overridesQuery;
  const { data: oneTimeSlots = NO_SLOTS } = oneTimeSlotsQuery;
  const { data: specialClasses = NO_SPECIALS } = specialClassesQuery;

  return {
    /** The template's first load (`loadFailed()` → the page's recovery box). */
    initialLoad,
    /** The viewed week's reads - a failure must never show the week as "template only". */
    weekQueries: [overridesQuery, oneTimeSlotsQuery, specialClassesQuery],
    recurringSlots,
    setRecurringSlots,
    classes,
    coaches,
    loading,
    overrides,
    oneTimeSlots,
    specialClasses,
    fetchSchedule,
  };
}
