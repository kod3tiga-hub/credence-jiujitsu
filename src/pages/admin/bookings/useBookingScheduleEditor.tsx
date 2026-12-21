import { useCallback, useEffect, useMemo, useState } from "react";
import { showFailureToast } from "@/components/shared/failureToast";
import { loadError, loadFailed } from "@/lib/recoveryHelp";
import { format, startOfWeek } from "date-fns";
import { parseYmd } from "@/lib/format";
import { mergeWithOverrides } from "@/components/admin/schedule/schedule-utils";
import { computeWeekDates } from "@/components/admin/schedule/scheduleSelectors";
import { useScheduleManagerData } from "@/components/admin/schedule/useScheduleManagerData";
import { useScheduleDialogs } from "@/components/admin/schedule/useScheduleDialogs";
import { useScheduleActions } from "@/components/admin/schedule/useScheduleActions";
import { canChooseSpecialFor, useSpecialClassEntry } from "@/components/admin/schedule/useSpecialClassEntry";
import { fetchCancellableBookingCount, fetchCancellableSessionBookingCount } from "@/components/admin/schedule/scheduleData";
import ScheduleFormDialog from "@/components/admin/schedule/ScheduleFormDialog";
import type { ScheduleMode } from "@/components/admin/schedule/scheduleTypes";
import type { ReasonAnswer } from "@/components/admin/cancelReasons/useReasonPrompt";
import RemoveSessionDialog, { type RemoveSessionState } from "./RemoveSessionDialog";
import {
  removeOptions, resolveSession, sessionHasStarted, sessionIsCancelled, startOfClassTime,
  type ResolvedSession, type SessionRef,
} from "./bookingScheduleEdit";

export interface EditableSession extends SessionRef {
  class_name: string;
  class_time: string;
}

interface Params {
  /** The day the Bookings page is showing; the schedule is loaded for its week. */
  selectedDay: string;
  /** The viewer may open Schedule (admin, or a moderator with that grant). */
  enabled: boolean;
  isAdmin: boolean;
}

/**
 * The Schedule page's form and actions, opened from a session on the Bookings page. The choice the
 * Schedule page makes with its Template / This Week toggle is asked inside the form instead: "This
 * date only" (an override, or a class of its own on that date) or "Every week" (the weekly
 * schedule). Everything is written by the same useScheduleActions the Schedule page uses.
 */
export function useBookingScheduleEditor({ selectedDay, enabled, isAdmin }: Params) {
  const weekStart = useMemo(() => startOfWeek(parseYmd(selectedDay), { weekStartsOn: 1 }), [selectedDay]);
  const weekDates = useMemo(() => computeWeekDates(weekStart), [weekStart]);
  const data = useScheduleManagerData({ mode: "week", weekStart, weekDates, enabled });
  const dialogs = useScheduleDialogs();
  const [scope, setScope] = useState<ScheduleMode>("week");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  /** The session the open form started from (null = Add). */
  const [formSession, setFormSession] = useState<EditableSession | null>(null);
  const [remove, setRemove] = useState<(RemoveSessionState & { resolved: ResolvedSession }) | null>(null);
  const [removing, setRemoving] = useState(false);

  const isWeekMode = scope === "week";
  const todayIso = format(new Date(), "yyyy-MM-dd");
  const nowTimeStr = format(new Date(), "HH:mm");

  const weekSlots = useMemo(
    () => mergeWithOverrides(data.recurringSlots, data.overrides, weekDates),
    [data.recurringSlots, data.overrides, weekDates],
  );
  const slots = useMemo(
    () => (isWeekMode ? [...weekSlots, ...data.oneTimeSlots] : data.recurringSlots),
    [isWeekMode, weekSlots, data.oneTimeSlots, data.recurringSlots],
  );

  const actions = useScheduleActions({
    recurringSlots: data.recurringSlots,
    setRecurringSlots: data.setRecurringSlots,
    classes: data.classes,
    coaches: data.coaches,
    overrides: data.overrides,
    specialClasses: data.specialClasses,
    oneTimeSlots: data.oneTimeSlots,
    fetchSchedule: data.fetchSchedule,
    slots, isWeekMode, weekDates, todayIso, nowTimeStr,
    selectedIds, setSelectedIds, dialogs,
  });

  const resolve = useCallback(
    (session: SessionRef) => resolveSession({
      session,
      recurringSlots: data.recurringSlots,
      weekSlots,
      oneTimeSlots: data.oneTimeSlots,
      specialClasses: data.specialClasses,
    }),
    [data.recurringSlots, weekSlots, data.oneTimeSlots, data.specialClasses],
  );

  const special = useSpecialClassEntry({
    fetchSchedule: data.fetchSchedule,
    classes: data.classes,
    coaches: data.coaches,
    canRemove: isAdmin,
    todayIso,
    findSlot: (scheduleId) =>
      weekSlots.find((slot) => (slot.original_schedule_id ?? slot.id) === scheduleId)
      ?? data.oneTimeSlots.find((slot) => slot.id === scheduleId),
    onEditSession: (slot) => {
      setScope("week");
      actions.openEditDialog(slot);
    },
  });

  // What a session card may do
  // Only over a schedule that loaded: against a failed read every session would resolve to nothing
  // and Add would act on an empty week.
  const scheduleFailed = loadFailed(data.initialLoad, data.weekQueries);
  const ready = enabled && data.initialLoad.isSuccess && !scheduleFailed;
  useEffect(() => {
    if (!enabled || !scheduleFailed) return;
    showFailureToast({
      title: "Couldn't load the schedule for editing",
      error: loadError(data.initialLoad, data.weekQueries),
      next: "The bookings are shown, but sessions can't be edited from here until it loads. Edit them on the Schedule page, or open Bookings again in a moment.",
    });
  }, [enabled, scheduleFailed]); // eslint-disable-line react-hooks/exhaustive-deps
  const isLocked = (session: EditableSession) =>
    sessionHasStarted(session.occurrence_date, startOfClassTime(session.class_time), todayIso, nowTimeStr);

  const canEdit = (session: EditableSession) =>
    ready && !isLocked(session) && resolve(session).kind !== "none";

  const canRemove = (session: EditableSession) => {
    if (!ready || isLocked(session)) return false;
    const resolved = resolve(session);
    if (resolved.kind === "special") return true;
    const options = removeOptions(resolved.kind, isAdmin);
    return options.thisDate || options.everyWeek;
  };

  /** Cancelled for that date: the red calendar restores it (or deletes every week). */
  const isCancelled = (session: EditableSession) => ready && sessionIsCancelled(resolve(session));

  const canAdd = (dateYmd: string) => ready && dateYmd >= todayIso;

  // Add / Edit
  const openAdd = (dateYmd: string) => {
    setFormSession(null);
    setScope("week");
    actions.openAddDialog(parseYmd(dateYmd).getDay(), "18:00", true);
  };

  const openEdit = (session: EditableSession) => {
    const resolved = resolve(session);
    if (resolved.kind === "special" && resolved.special) {
      void special.openSpecialById(resolved.special.id);
      return;
    }
    if (!resolved.dateSlot) return;
    setFormSession(session);
    setScope("week");
    actions.openEditDialog(resolved.dateSlot);
  };

  /** Switching scope while editing re-reads the form from that scope's row. */
  const changeScope = (next: ScheduleMode) => {
    if (next === scope) return;
    setScope(next);
    if (!formSession) return;
    const resolved = resolve(formSession);
    const slot = next === "template" ? resolved.templateSlot : resolved.dateSlot;
    if (slot) actions.openEditDialog(slot);
  };

  const formResolved = formSession ? resolve(formSession) : null;
  const formDate = formSession?.occurrence_date
    ?? weekDates.find((wd) => wd.dow === dialogs.formData?.day_of_week)?.dateStr;

  const formDateIsPast = useMemo(() => {
    if (!isWeekMode || !dialogs.formData || !formDate) return false;
    return sessionHasStarted(formDate, dialogs.formData.start_time, todayIso, nowTimeStr);
  }, [isWeekMode, dialogs.formData, formDate, todayIso, nowTimeStr]);

  const canChooseSpecial = canChooseSpecialFor({
    formDateIsPast, editingSlotId: dialogs.editingSlotId, isWeekMode, slots,
  });

  const handleChooseSpecial = () => {
    const form = dialogs.formData;
    if (!form) return;
    const editedSlot = dialogs.editingSlotId
      ? slots.find((slot) => slot.id === dialogs.editingSlotId)
      : null;
    dialogs.setDialogOpen(false);
    dialogs.setFormData(null);
    special.chooseSpecial({
      form, editedSlot, isWeekMode, weekDates, specialClasses: data.specialClasses,
    });
  };

  // Remove
  const countFor = async (resolved: ResolvedSession, date: string, nextScope: ScheduleMode) => {
    if (nextScope === "template") {
      return resolved.templateSlot ? fetchCancellableBookingCount([resolved.templateSlot.id]) : 0;
    }
    // Restoring cancels nothing.
    if (resolved.kind === "added" || !resolved.dateSlot || sessionIsCancelled(resolved)) return 0;
    const scheduleId = resolved.kind === "one-time"
      ? resolved.dateSlot.id
      : resolved.dateSlot.original_schedule_id ?? resolved.dateSlot.id;
    return fetchCancellableSessionBookingCount(scheduleId, [date]);
  };

  const loadRemoveCount = (resolved: ResolvedSession, date: string, nextScope: ScheduleMode) => {
    void countFor(resolved, date, nextScope).then((count) =>
      setRemove((current) =>
        current && current.date === date && current.scope === nextScope
          ? { ...current, count: count ?? null, countFailed: count === null }
          : current,
      ),
    );
  };

  const requestRemove = (session: EditableSession) => {
    const resolved = resolve(session);
    if (resolved.kind === "special" && resolved.special) {
      special.requestRemoveSpecial(resolved.special, resolved.dateSlot);
      return;
    }
    const options = removeOptions(resolved.kind, isAdmin);
    if (!options.thisDate && !options.everyWeek) return;
    const firstScope: ScheduleMode = options.thisDate ? "week" : "template";
    setRemove({
      className: session.class_name,
      classTime: session.class_time,
      date: session.occurrence_date,
      scope: firstScope,
      thisDate: options.thisDate,
      everyWeek: options.everyWeek,
      restores: sessionIsCancelled(resolved),
      count: null,
      resolved,
    });
    loadRemoveCount(resolved, session.occurrence_date, firstScope);
  };

  const changeRemoveScope = (next: ScheduleMode) => {
    if (!remove || remove.scope === next) return;
    setRemove({ ...remove, scope: next, count: null, countFailed: false });
    loadRemoveCount(remove.resolved, remove.date, next);
  };

  const confirmRemove = async (reason: ReasonAnswer | null) => {
    if (!remove) return;
    const { resolved, date } = remove;
    setRemoving(true);
    try {
      if (remove.scope === "template" && resolved.templateSlot) {
        await actions.executeDelete(resolved.templateSlot, reason);
      } else if (resolved.kind === "added" && resolved.dateSlot?.override_id) {
        // An old added override is deleted (it never held bookings - nothing to cancel).
        await actions.handleResetToTemplate(resolved.dateSlot);
      } else if (resolved.dateSlot) {
        await actions.setCancelledOnDate(resolved.dateSlot, date, !remove.restores, { reason: reason ?? undefined });
      }
      setRemove(null);
    } finally {
      setRemoving(false);
    }
  };

  const dialogsNode = enabled ? (
    <>
      <ScheduleFormDialog
        open={dialogs.dialogOpen}
        onOpenChange={dialogs.setDialogOpen}
        formData={dialogs.formData}
        setFormData={dialogs.setFormData}
        classes={data.classes.map((c) => ({ id: c.id, name: c.name }))}
        coaches={data.coaches}
        onSave={actions.handleSave}
        isWeekMode={isWeekMode}
        overrideDurationWeeks={dialogs.overrideDurationWeeks}
        onOverrideDurationChange={dialogs.setOverrideDurationWeeks}
        isPastDate={formDateIsPast}
        bookingCount={dialogs.editBookingCount}
        onChooseSpecial={canChooseSpecial ? handleChooseSpecial : undefined}
        scope={dialogs.formData?.specific_date ? undefined : scope}
        onScopeChange={dialogs.formData?.specific_date ? undefined : changeScope}
        scopeDate={dialogs.formData?.specific_date ?? formDate}
        scopeWeeklyDisabled={!!formSession && formResolved?.kind !== "weekly"}
      />

      <RemoveSessionDialog
        state={remove}
        working={removing}
        onScopeChange={changeRemoveScope}
        onOpenChange={(open) => { if (!open) setRemove(null); }}
        onConfirm={(reason) => void confirmRemove(reason)}
      />

      {/* Why a date is cancelled from the Bookings form (Active unchecked, REPLACE CLASS) */}
      {actions.reasonPrompt}

      {special.dialogs}
    </>
  ) : null;

  return { canAdd, canEdit, canRemove, isCancelled, openAdd, openEdit, requestRemove, dialogs: dialogsNode };
}

export type BookingScheduleEditor = ReturnType<typeof useBookingScheduleEditor>;
