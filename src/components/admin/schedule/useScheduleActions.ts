import { Dispatch, SetStateAction } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { answerLost } from "@/lib/recoveryHelp";
import { FAILURE_NEXT_FORM_KEPT, refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { failureOf } from "@/lib/failureMessage";
import { refuseWhileOffline } from "@/lib/offline";
import { showUndoToast } from "./undoToast";
import { format, addDays } from "date-fns";
import {
  formatTime, addMinutes, inferTrainingFormat,
} from "./schedule-utils";
import {
  fetchCancellableBookingCount, fetchCancellableSessionBookingCount, fetchUpcomingBookingCount,
} from "./scheduleData";
import {
  CANCEL_DATE_BUTTON, PAST_DATE_READ_ONLY, RESTORE_BOOKINGS_NOTICE, cancelledBookingsToast, cancelSessionBookingNotice,
  cancelSessionReasonPrompt, cancelSessionTitle, deleteSlotsDescription, replaceClassDescription, resetDateToast,
} from "./scheduleDeleteCopy";
import { saveOneTimeClass } from "@/services/schedule/oneTimeClass";
import { cancelSessionDate, deleteScheduleSlots } from "@/services/schedule/scheduleCancel";
import { MEMBERS_SEE_REASON, reasonArgs } from "@/lib/cancelReasons";
import { useReasonPrompt, type ReasonAnswer } from "@/components/admin/cancelReasons/useReasonPrompt";
import { saveSpecialClass } from "@/services/specialClasses/specialClassAdmin";
import { GUEST_COACHES_KEY, addGuestCoach, guestCoachKey, setSessionTakeover } from "@/services/schedule/guestCoaches";
import { GUEST_ON_ONE_DATE } from "./chipDrop";
import type { ScheduleDialogsState } from "./useScheduleDialogs";
import type { ScheduleFormData } from "./ScheduleFormDialog";
import { SPECIAL_CLASS_LABEL, takeoverAutoTitle, type SpecialClassRow } from "@/lib/specialClasses";
import type {
  ScheduleSlot, ScheduleOverride, WeekDate, CoachOption, ClassOption,
} from "./scheduleTypes";

interface Params {
  recurringSlots: ScheduleSlot[];
  setRecurringSlots: Dispatch<SetStateAction<ScheduleSlot[]>>;
  classes: ClassOption[];
  coaches: CoachOption[];
  overrides: ScheduleOverride[];
  /** Special classes in the viewed week - an edit must not cancel a session that carries one. */
  specialClasses: SpecialClassRow[];
  oneTimeSlots: ScheduleSlot[];
  fetchSchedule: (coachList?: CoachOption[]) => Promise<void>;
  slots: ScheduleSlot[];
  isWeekMode: boolean;
  weekDates: WeekDate[];
  todayIso: string;
  nowTimeStr: string;
  selectedIds: Set<string>;
  setSelectedIds: Dispatch<SetStateAction<Set<string>>>;
  dialogs: ScheduleDialogsState;
}

/** All Schedule Manager mutations and the dialog-open helpers; the handlers read their inputs from `params`. */
export function useScheduleActions(params: Params) {
  const {
    recurringSlots, setRecurringSlots, classes, coaches, overrides, specialClasses, oneTimeSlots, fetchSchedule,
    slots, isWeekMode, weekDates, todayIso, nowTimeStr,
    selectedIds, setSelectedIds, dialogs,
  } = params;
  const { askReason, reasonPrompt } = useReasonPrompt();

  const {
    setFormData, setDialogOpen, setEditingSlotId, editingSlotId,
    overrideDurationWeeks, setOverrideDurationWeeks,
    setDeleteConfirm, setEditBookingCount,
    formData,
  } = dialogs;

  const queryClient = useQueryClient();

  const fetchBookingCount = (scheduleId: string): Promise<number> =>
    fetchUpcomingBookingCount(scheduleId, todayIso);

  // Every schedule change can change what the Bookings page shows (a session's time,
  // coach, or whether it runs at all), and one-time sessions live in their own caches.
  const refreshAfterChange = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "bookings"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "schedule-one-time-slots"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "special-classes"] });
  };

  /** The date a slot falls on in the viewed week (a one-time slot carries its own). */
  const dateOfSlot = (slot: Pick<ScheduleSlot, "day_of_week" | "specific_date">): string | null =>
    slot.specific_date || weekDates.find((d) => d.dow === slot.day_of_week)?.dateStr || null;

  /**
   * Asks why a session is cancelled on some dates - always - and says how many
   * bookings that cancels (the database cancels them - trg_cancel_bookings_on_override_cancel). Null
   * when the admin backs out; the count is passed on for the toast. `scheduleId` null = an old added
   * class that holds no bookings.
   */
  const askSessionReason = async (
    scheduleId: string | null,
    dates: string[],
  ): Promise<{ count: number | null; reason: ReasonAnswer } | null> => {
    const count = scheduleId ? await fetchCancellableSessionBookingCount(scheduleId, dates) : 0;
    const reason = await askReason({
      context: "session",
      title: cancelSessionTitle,
      description: cancelSessionReasonPrompt(dates.length),
      warning: cancelSessionBookingNotice(count, dates.length),
      confirmLabel: CANCEL_DATE_BUTTON,
      required: true,
      memberLine: count !== 0 ? MEMBERS_SEE_REASON : null,
    });
    return reason ? { count, reason } : null;
  };

  const setupUndo = (description: string, revertFn: () => Promise<void>) => {
    showUndoToast(description, revertFn);
  };

  // Drag/drop moves are staged locally - see usePendingScheduleMoves + the
  // staged handlers in ScheduleManager.tsx (no per-move confirmation here).

  const handleSelect = (id: string, shiftKey: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey) {
        if (next.has(id)) next.delete(id);
        else next.add(id);
      } else {
        if (next.has(id) && next.size === 1) next.clear();
        else {
          next.clear();
          next.add(id);
        }
      }
      return next;
    });
  };

  /** `prefill`: a chip dropped on an empty slot fills in its class, coach or guest. */
  const openAddDialog = (dow: number, time: string, skipPastCheck = false, prefill: Partial<ScheduleFormData> = {}) => {
    if (isWeekMode && !skipPastCheck) {
      const dateStr = weekDates.find((wd) => wd.dow === dow)?.dateStr ?? "";
      if (dateStr && (dateStr < todayIso || (dateStr === todayIso && time < nowTimeStr))) return;
    }
    setEditingSlotId(undefined);
    setOverrideDurationWeeks(1);
    setFormData({
      class_id: "", coach_ids: [], day_of_week: dow,
      start_time: time, end_time: addMinutes(time, 90), room: "", is_cancelled: false,
      training_format: null, guest_coach: "", initial_guest_coach: "",
      ...prefill,
    });
    setDialogOpen(true);
  };

  const openEditDialog = (slot: ScheduleSlot) => {
    // This Week: the guest coach of a takeover on this session's date.
    const sessionDate = isWeekMode ? dateOfSlot(slot) : null;
    const takeover = sessionDate && !slot.specific_date
      ? specialClasses.find((row) => row.schedule_id === (slot.original_schedule_id ?? slot.id) && row.session_date === sessionDate)
      : null;
    const guest = takeover?.coach_display?.trim() ?? "";
    setEditingSlotId(slot.id);
    setFormData({
      guest_coach: guest,
      initial_guest_coach: guest,
      id: slot.override_id || slot.id,
      class_id: slot.class_id,
      coach_ids: slot.coach_ids || (slot.coach_id ? [slot.coach_id] : []),
      day_of_week: slot.day_of_week,
      start_time: formatTime(slot.start_time),
      end_time: formatTime(slot.end_time),
      room: slot.room || "",
      is_cancelled: slot.is_cancelled,
      training_format: slot.training_format ?? inferTrainingFormat(slot.class_type),
      specific_date: slot.specific_date ?? null,
    });
    setEditBookingCount(null);
    setDialogOpen(true);
    fetchBookingCount(slot.id).then((count) => setEditBookingCount(count));
  };

  const handleSave = async () => {
    if (!formData?.class_id) {
      toast({ title: "Error", description: "Please select a class", variant: "destructive" });
      return;
    }
    // The database refuses an end time that is not later than the start time on every save path
    // (valid_time_range, save_session_override, save_special_class), but the admin saw only "Couldn't
    // save the schedule". Say why here, before anything is sent; the form keeps what was typed. Times
    // are zero-padded "HH:MM", so the text comparison is the time comparison.
    if (formData.start_time && formData.end_time && formData.end_time <= formData.start_time) {
      toast({
        title: "Can't save this schedule",
        description: "The end time must be later than the start time. Change the times and save again.",
        variant: "destructive",
      });
      return;
    }
    // Nothing is sent offline; the dialog keeps what was typed.
    if (refusedOffline("Couldn't save the schedule")) return;

    // A class that runs on one date only is its own row: edit it in place, in either mode.
    if (formData.specific_date && formData.id) {
      await handleSaveOneTime(formData.id, formData.specific_date);
      return;
    }

    if (isWeekMode) {
      await handleSaveOverride();
      return;
    }

    const payload = {
      class_id: formData.class_id,
      coach_id: formData.coach_ids[0] || null,
      extra_coach_ids: formData.coach_ids.slice(1),
      day_of_week: formData.day_of_week,
      start_time: formData.start_time,
      end_time: formData.end_time,
      room: formData.room || null,
      is_cancelled: formData.is_cancelled,
      is_recurring: true,
      training_format: formData.training_format ?? null,
    };

    try {
      if (formData.id) {
        const { error } = await supabase.from("class_schedule").update(payload).eq("id", formData.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("class_schedule").insert(payload);
        if (error) throw error;
      }
      await fetchSchedule();
      refreshAfterChange();
      setDialogOpen(false);
      setFormData(null);
      toast({ title: formData.id ? "Schedule updated" : "Schedule created" });
    } catch (e) {
      console.error(e);
      showFailureToast({ title: "Couldn't save the schedule", error: e, unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
    }
  };

  /** Creates or edits a class that runs on one date only (bookable, not a special class). */
  const handleSaveOneTime = async (id: string | undefined, date: string) => {
    if (!formData) return;
    const existing = id ? oneTimeSlots.find((slot) => slot.id === id) : null;

    const clash = oneTimeSlots.find(
      (slot) =>
        slot.id !== id &&
        slot.specific_date === date &&
        !slot.is_cancelled &&
        formatTime(slot.start_time) === formData.start_time,
    );
    if (clash) {
      toast({
        title: "That time is taken",
        description: `${clash.class_name} already starts at ${formData.start_time} on ${date}.`,
        tone: "info",
      });
      return;
    }

    // Switching it off cancels that date's bookings - ask why and say so first.
    let cancelled: number | null = 0;
    let reason: ReasonAnswer | null = null;
    if (id && formData.is_cancelled && !existing?.is_cancelled) {
      const answer = await askSessionReason(id, [date]);
      if (!answer) return;
      cancelled = answer.count;
      reason = answer.reason;
    }

    const result = await saveOneTimeClass({
      id,
      date,
      class_id: formData.class_id,
      coach_ids: formData.coach_ids,
      start_time: formData.start_time,
      end_time: formData.end_time,
      room: formData.room,
      is_cancelled: formData.is_cancelled,
      training_format: formData.training_format ?? null,
      ...(reason ? { cancelReason: reason.text, cancelNote: reason.note } : {}),
    });
    if (!result.success) {
      showFailureToast({ title: "Couldn't save the class", error: failureOf(result) });
      return;
    }

    refreshAfterChange();
    setDialogOpen(false);
    setFormData(null);
    toast({
      title: id ? "Class updated" : `Class added for ${date}`,
      description: cancelled && cancelled > 0 ? cancelledBookingsToast(cancelled) : undefined,
    });
  };

  const handleSaveOverride = async () => {
    if (!formData) return;

    try {
      refuseWhileOffline("change");
      const dayInfo = weekDates.find((d) => d.dow === formData.day_of_week);
      if (!dayInfo) {
        toast({ title: "Error", description: "Invalid day", variant: "destructive" });
        return;
      }

      const originalSlot =
        editingSlotId && !editingSlotId.startsWith("override-")
          ? recurringSlots.find((s) => s.id === editingSlotId)
          : null;
      const editedAddedOverrideId = editingSlotId?.startsWith("override-")
        ? editingSlotId.replace("override-", "")
        : null;

      const targetDates = Array.from({ length: overrideDurationWeeks }, (_, index) =>
        format(addDays(dayInfo.date, index * 7), "yyyy-MM-dd"),
      );
      const { data: existingOverrides, error: overridesError } = await supabase
        .from("schedule_overrides")
        .select("*")
        .in("override_date", targetDates);
      if (overridesError) throw overridesError;

      // Guest coach: one date, saved with the session in one transaction.
      const guest = (formData.guest_coach ?? "").trim();
      const guestChanged = guestCoachKey(guest) !== guestCoachKey(formData.initial_guest_coach);
      if (guestChanged) {
        if (editedAddedOverrideId) {
          toast({ title: GUEST_ON_ONE_DATE, tone: "info" });
          return;
        }
        if (overrideDurationWeeks !== 1) {
          toast({ title: "A guest coach is for one date", description: "Set Apply for to this week only.", tone: "info" });
          return;
        }
        if (guest && formData.is_cancelled) {
          toast({ title: "A cancelled class can't have a guest coach", description: "Tick Active, or clear the guest coach.", tone: "info" });
          return;
        }
      }

      // A special class is announced on the homepage, so an override must not quietly
      // cancel or retime the session that carries it. The admin edits or removes the
      // special class first - unless this save changes its guest coach, which goes through
      // set_session_takeover with the session (a takeover moves within its day).
      const blockedBySpecial = !guestChanged && specialClasses.find((special) => {
        if (!targetDates.includes(special.session_date)) return false;
        const slotId = originalSlot?.original_schedule_id ?? originalSlot?.id;
        return !!slotId && special.schedule_id === slotId;
      });
      if (blockedBySpecial) {
        toast({
          title: "Special class on this session",
          description: `"${blockedBySpecial.title}" runs on ${blockedBySpecial.session_date}. Edit or remove the special class first.`,
          tone: "info",
        });
        return;
      }

      // A one-time session already holding that minute would end up in the same cell.
      const clashingOneTime = oneTimeSlots.find(
        (slot) =>
          slot.id !== originalSlot?.id &&
          targetDates.includes(slot.specific_date || "") &&
          formatTime(slot.start_time) === formData.start_time,
      );
      if (clashingOneTime) {
        toast({
          title: "That time is taken",
          description: `${clashingOneTime.class_name} already starts at ${formData.start_time} on ${clashingOneTime.specific_date}.`,
          tone: "info",
        });
        return;
      }

      const conflicts: Array<{
        date: string;
        scheduleId: string | null;
        overrideId: string | null;
        className: string;
      }> = [];

      for (const targetDate of targetDates) {
        const dateOverrides = (existingOverrides || []).filter(
          (override) => override.override_date === targetDate,
        );
        const overrideBySchedule = new Map(
          dateOverrides
            .filter((override) => override.schedule_id)
            .map((override) => [override.schedule_id as string, override]),
        );

        for (const slot of recurringSlots.filter((item) => item.day_of_week === formData.day_of_week)) {
          if (slot.id === originalSlot?.id) continue;
          const override = overrideBySchedule.get(slot.id);
          if (override?.override_type === "cancelled" || override?.is_cancelled) continue;
          const effectiveStart = formatTime(override?.start_time || slot.start_time);
          if (effectiveStart !== formData.start_time) continue;
          conflicts.push({
            date: targetDate,
            scheduleId: slot.id,
            overrideId: override?.id || null,
            className: slot.class_name,
          });
        }

        for (const override of dateOverrides.filter(
          (item) => item.override_type === "added" && !item.is_cancelled,
        )) {
          if (override.id === editedAddedOverrideId) continue;
          if (formatTime(override.start_time) !== formData.start_time) continue;
          const className =
            classes.find((item) => item.id === override.class_id)?.name || "Added class";
          conflicts.push({
            date: targetDate,
            scheduleId: null,
            overrideId: override.id,
            className,
          });
        }
      }

      // A takeover is saved without the REPLACE path: it must start at a free time.
      if (guestChanged && conflicts.length > 0) {
        toast({ title: "That time is taken", description: `${conflicts[0].className} already starts at ${formData.start_time}. Pick a free time for a guest coach.`, tone: "info" });
        return;
      }

      // Every question is asked before anything is written: answering "no" to any of
      // them must leave the schedule exactly as it was. A replaced class is cancelled on its
      // date, so it asks why; the same reason covers this session if it is
      // cancelled too.
      let reason: ReasonAnswer | null = null;
      if (conflicts.length > 0) {
        const summary = conflicts
          .map((conflict) => `${conflict.date}: ${conflict.className}`)
          .join("\n");
        reason = await askReason({
          context: "session",
          title: "REPLACE CLASS",
          description: replaceClassDescription(summary, conflicts.length),
          confirmLabel: "Replace",
          required: true,
          memberLine: MEMBERS_SEE_REASON,
        });
        if (!reason) return;
      }

      // Unchecking Active cancels the session on those dates, and its bookings with it. A date
      // shown as cancelled already keeps the reason it was cancelled with.
      let cancelledCount: number | null = 0;
      const shownSlot = slots.find((item) => item.id === editingSlotId);
      if (originalSlot && formData.is_cancelled && !shownSlot?.is_cancelled) {
        if (reason) {
          cancelledCount = await fetchCancellableSessionBookingCount(originalSlot.id, targetDates);
        } else {
          const answer = await askSessionReason(originalSlot.id, targetDates);
          if (!answer) return;
          cancelledCount = answer.count;
          reason = answer.reason;
        }
      }

      const isNewOneTime = !originalSlot && !editedAddedOverrideId;
      if (guestChanged) {
        const takenOverClass = classes.find((item) => item.id === formData.class_id)?.name ?? null;
        const className = takenOverClass || "Class Takeover";
        const session = {
          class_id: formData.class_id,
          coach_ids: formData.coach_ids,
          start_time: formData.start_time,
          end_time: formData.end_time,
          room: formData.room || null,
          is_cancelled: formData.is_cancelled,
          training_format: formData.training_format ?? null,
        };
        // A weekly session: its values only when they changed - an unchanged override would tell
        // booked members about a change that is not one.
        const shown = originalSlot ? slots.find((item) => item.id === editingSlotId) ?? originalSlot : null;
        const sessionChanged = !!shown && (
          shown.class_id !== session.class_id
          || (shown.coach_ids || []).join() !== session.coach_ids.join()
          || formatTime(shown.start_time) !== session.start_time
          || formatTime(shown.end_time) !== session.end_time
          || (shown.room || null) !== session.room
          || (shown.training_format ?? null) !== session.training_format
          || !!shown.is_cancelled !== session.is_cancelled
        );
        const result = originalSlot
          ? await setSessionTakeover({
              scheduleId: originalSlot.id,
              date: targetDates[0],
              session: sessionChanged ? session : null,
              guestName: guest || null,
              remove: !guest,
            })
          // A new class on one date with a guest: a special class with its own session, as a guest
          // chip on an empty slot will make.
          : await saveSpecialClass({
              scheduleId: null,
              sessionDate: targetDates[0],
              session: { ...session, class_id: session.class_id || null },
              details: {
                label: SPECIAL_CLASS_LABEL, title: takeoverAutoTitle(guest, takenOverClass), coach_display: guest,
                description: null, highlights: [], price_label: null, price_note: null, poster_url: null,
              },
            });
        if (!result.success) {
          showFailureToast({ title: "Couldn't save the schedule", error: failureOf(result), unchanged: "Nothing was saved.", next: FAILURE_NEXT_FORM_KEPT });
          return;
        }
        // set_session_takeover adds a new name to the list itself; a new one-date class does it here
        // (a name already on the list is refused, which is fine).
        if (!originalSlot && guest) await addGuestCoach(guest);
        await queryClient.invalidateQueries({ queryKey: ["admin", "schedule-overrides"] });
        void queryClient.invalidateQueries({ queryKey: GUEST_COACHES_KEY });
        refreshAfterChange();
        setDialogOpen(false);
        setFormData(null);
        toast({
          title: guest ? `${guest} takes over ${className} on ${targetDates[0]}` : "Takeover removed",
          description: guest ? "Announced to members." : "Its announcement was removed too.",
        });
        return;
      }

      // One transaction: the replaced classes, then the change itself - all or nothing.
      // With no slot and no old added override, it is a class added for one date only,
      // saved as a bookable one-time slot.
      const { error: saveError } = await supabase.rpc("save_session_override", {
        p_dates: isNewOneTime ? [targetDates[0]] : targetDates,
        p_session: {
          class_id: formData.class_id,
          coach_ids: formData.coach_ids,
          start_time: formData.start_time,
          end_time: formData.end_time,
          room: formData.room || null,
          is_cancelled: formData.is_cancelled,
          training_format: formData.training_format ?? null,
        },
        p_schedule_id: originalSlot?.id,
        p_added_override_id: editedAddedOverrideId ?? undefined,
        p_replace: conflicts.map((conflict) =>
          conflict.overrideId
            ? { date: conflict.date, override_id: conflict.overrideId }
            : { date: conflict.date, schedule_id: conflict.scheduleId },
        ),
        ...reasonArgs(reason?.choice ?? null, reason?.note ?? ""),
      });
      if (saveError) throw saveError;

      await queryClient.invalidateQueries({ queryKey: ["admin", "schedule-overrides"] });
      refreshAfterChange();
      setDialogOpen(false);
      setFormData(null);
      toast({
        title: isNewOneTime
          ? `Class added for ${targetDates[0]}`
          : `Override saved for ${overrideDurationWeeks === 1 ? "this week" : `${overrideDurationWeeks} weeks`}`,
        description: cancelledCount && cancelledCount > 0 ? cancelledBookingsToast(cancelledCount) : undefined,
      });
    } catch (e) {
      console.error(e);
      // The save is one transaction, so an answer from the database means nothing changed (its own
      // reason, e.g. a one-time class already at that minute, is shown when there is one). A lost
      // answer may have saved all the same.
      showFailureToast({
        title: "Couldn't save the schedule",
        error: e,
        next: answerLost((e ?? {}) as { code?: string })
          ? "We didn't hear back, so it may have saved. Reload the schedule and check before saving again."
          : "Nothing was changed. Try again; if it keeps happening, tap Copy details and send them to the developer.",
      });
    }
  };

  const handleResetToTemplate = async (slot: ScheduleSlot) => {
    if (!slot.override_id) return;
    const title = `Couldn't reset ${slot.class_name} to the weekly schedule`;
    if (refusedOffline(title)) return;

    const { error } = await supabase.from("schedule_overrides").delete().eq("id", slot.override_id);
    if (error) {
      showFailureToast({ title, error, unchanged: "The session keeps its change." });
      return;
    }

    await queryClient.invalidateQueries({ queryKey: ["admin", "schedule-overrides"] });
    refreshAfterChange();
    toast({ title: "Reset to recurring template" });
  };

  const handleResetWeekToTemplate = async () => {
    const ids = overrides.map((o) => o.id);
    if (ids.length === 0) return;
    if (refusedOffline("Couldn't reset the week")) return;

    const { error } = await supabase.from("schedule_overrides").delete().in("id", ids);
    if (error) {
      showFailureToast({ title: "Couldn't reset the week", error, unchanged: "This week's changes are still there." });
      return;
    }

    await queryClient.invalidateQueries({ queryKey: ["admin", "schedule-overrides"] });
    refreshAfterChange();
    toast({ title: "Week reset to recurring template" });
  };

  /**
   * Cancels (or restores) one session on one date. Cancelling asks why and goes through
   * cancel_session_date: a weekly slot gets a cancelling override, a one-time slot is switched off
   * itself, and that date's upcoming bookings are cancelled with the reason. Restoring never brings
   * cancelled bookings back. Resolves whether it ran.
   */
  const setCancelledOnDate = async (
    slot: ScheduleSlot,
    dateStr: string,
    cancelled: boolean,
    /** The caller's own dialog already showed the count and asked why. */
    options: { reason?: ReasonAnswer } = {},
  ): Promise<boolean> => {
    // Past dates are read-only, and so is a session that has already started.
    if (dateStr < todayIso || (dateStr === todayIso && formatTime(slot.start_time) <= nowTimeStr)) {
      toast({ title: PAST_DATE_READ_ONLY, tone: "info" });
      return false;
    }
    const failTitle = `Couldn't ${cancelled ? "cancel" : "restore"} ${slot.class_name} on ${dateStr}`;
    if (refusedOffline(failTitle)) return false;
    const isAddedOverride = slot.override_type === "added";
    const scheduleId = isAddedOverride ? null : slot.specific_date ? slot.id : slot.original_schedule_id ?? slot.id;
    let count: number | null = 0;

    let error: { message: string } | null = null;
    if (cancelled) {
      let reason = options.reason ?? null;
      if (!reason) {
        const answer = await askSessionReason(scheduleId, [dateStr]);
        if (!answer) return false;
        reason = answer.reason;
      }
      const result = await cancelSessionDate({
        scheduleId,
        date: dateStr,
        overrideId: slot.specific_date ? null : slot.override_id,
        reason,
      });
      error = result.error;
      count = result.data ?? null;
    } else if (slot.specific_date) {
      ({ error } = await supabase.from("class_schedule").update({ is_cancelled: false }).eq("id", slot.id));
    } else if (slot.override_id && slot.override_type === "cancelled") {
      // Restoring a plain cancellation removes it, so the date runs the weekly class again.
      // DELETE is admin-only and RLS skips it silently for a sub-admin, so then the row is
      // turned into an ordinary (uncancelled) override instead.
      const removed = await supabase.from("schedule_overrides").delete().eq("id", slot.override_id).select("id");
      error = removed.error;
      if (!error && (removed.data ?? []).length === 0) {
        ({ error } = await supabase
          .from("schedule_overrides")
          .update({ is_cancelled: false, override_type: "modified" })
          .eq("id", slot.override_id));
      }
    } else if (slot.override_id) {
      ({ error } = await supabase
        .from("schedule_overrides")
        .update({ is_cancelled: false, override_type: "modified" })
        .eq("id", slot.override_id));
    }
    if (error) {
      showFailureToast({ title: failTitle, error, unchanged: "Nothing was changed." });
      return false;
    }

    await queryClient.invalidateQueries({ queryKey: ["admin", "schedule-overrides"] });
    refreshAfterChange();
    toast({
      title: `${slot.class_name} ${cancelled ? "cancelled" : "restored"} for ${dateStr}`,
      description: cancelled
        ? (count && count > 0 ? cancelledBookingsToast(count) : undefined)
        : RESTORE_BOOKINGS_NOTICE,
    });
    return true;
  };

  const handleToggle = async (slot: ScheduleSlot) => {
    if (isWeekMode || slot.specific_date) {
      const dateStr = dateOfSlot(slot);
      if (!dateStr) return;
      await setCancelledOnDate(slot, dateStr, !slot.is_cancelled);
      return;
    }

    const newCancelled = !slot.is_cancelled;
    const toggleTitle = `Couldn't ${newCancelled ? "deactivate" : "activate"} ${slot.class_name}`;
    if (refusedOffline(toggleTitle)) return;
    const prevSlots = [...recurringSlots];
    setRecurringSlots((prev) => prev.map((s) => (s.id === slot.id ? { ...s, is_cancelled: newCancelled } : s)));

    const { error } = await supabase.from("class_schedule").update({ is_cancelled: newCancelled }).eq("id", slot.id);
    if (error) {
      setRecurringSlots(prevSlots);
      // Re-read: a lost answer may have saved, and the grid must show what is true.
      void fetchSchedule();
      showFailureToast({ title: toggleTitle, error, unchanged: "Nothing was changed." });
      return;
    }

    setupUndo(`${slot.class_name} ${newCancelled ? "deactivated" : "activated"}`, async () => {
      await supabase.from("class_schedule").update({ is_cancelled: !newCancelled }).eq("id", slot.id);
      setRecurringSlots(prevSlots);
    });
  };

  // A booking view that is open elsewhere must not keep showing cancelled rows.
  const refreshBookingViews = () =>
    queryClient.invalidateQueries({ queryKey: ["admin", "bookings"] });

  const handleDelete = (id: string) => {
    const slot = slots.find((s) => s.id === id);
    if (!slot) return;
    const removesOverride = isWeekMode && !!slot.override_id;
    setDeleteConfirm({ slot, bookingCount: null, removesOverride, date: removesOverride ? dateOfSlot(slot) : null });
    if (removesOverride) {
      fetchBookingCount(slot.id).then((count) =>
        setDeleteConfirm((prev) => (prev ? { ...prev, bookingCount: count } : null)),
      );
      return;
    }
    fetchCancellableBookingCount([slot.id]).then((count) =>
      setDeleteConfirm((prev) =>
        prev?.slot.id === slot.id ? { ...prev, bookingCount: count ?? 0, countFailed: count === null } : prev,
      ),
    );
  };

  /** `reason`: why, when the delete cancels bookings (DELETE SCHEDULE asks). */
  const executeDelete = async (slot: ScheduleSlot, reason?: ReasonAnswer | null) => {
    if (isWeekMode && slot.override_id) {
      const title = `Couldn't reset ${slot.class_name} on that date`;
      if (refusedOffline(title)) return;
      const { error } = await supabase.from("schedule_overrides").delete().eq("id", slot.override_id);
      if (error) {
        showFailureToast({ title, error, unchanged: "The date keeps its change." });
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["admin", "schedule-overrides"] });
      refreshAfterChange();
      const dateStr = dateOfSlot(slot);
      toast({ title: dateStr ? resetDateToast(slot.class_name, dateStr) : `${slot.class_name} reset to the weekly schedule` });
      return;
    }

    const deleteTitle = `Couldn't delete ${slot.class_name}`;
    if (refusedOffline(deleteTitle)) return;
    const id = slot.id;
    const prevSlots = [...recurringSlots];
    setRecurringSlots((prev) => prev.filter((s) => s.id !== id));

    // Counted again right before the delete (the dialog's number may be minutes
    // old): the database cancels exactly these bookings and notifies their members.
    const cancelled = await fetchCancellableBookingCount([id]);

    const { error } = await deleteScheduleSlots([id], reason);
    if (error) {
      setRecurringSlots(prevSlots);
      void fetchSchedule();
      showFailureToast({ title: deleteTitle, error, unchanged: "The slot is still on the schedule." });
      return;
    }

    if (cancelled === 0) {
      setupUndo(`${slot.class_name} deleted`, async () => {
        await supabase.from("class_schedule").insert({
          id: slot.id, class_id: slot.class_id, coach_id: slot.coach_id,
          extra_coach_ids: (slot.coach_ids || []).slice(1),
          day_of_week: slot.day_of_week, start_time: slot.start_time, end_time: slot.end_time,
          // A one-time class must come back on its own date, not as a weekly slot.
          specific_date: slot.specific_date ?? null,
          room: slot.room, is_cancelled: slot.is_cancelled, is_recurring: slot.is_recurring,
          training_format: slot.training_format ?? null,
        });
        setRecurringSlots(prevSlots);
        refreshAfterChange();
      });
    } else {
      // No Undo: bringing the slot back would not bring the bookings back, and
      // their members have already been told the class is cancelled.
      toast({ title: `${slot.class_name} deleted`, description: cancelledBookingsToast(cancelled) });
      void refreshBookingViews();
    }
    refreshAfterChange();
    setSelectedIds((prev) => {
      const n = new Set(prev);
      n.delete(id);
      return n;
    });
  };

  const handleDuplicate = async (slot: ScheduleSlot) => {
    if (isWeekMode) {
      toast({ title: "Duplicate is only available in Every Week", tone: "info" });
      return;
    }
    const duplicateTitle = `Couldn't duplicate ${slot.class_name}`;
    if (refusedOffline(duplicateTitle)) return;
    const { error } = await supabase.from("class_schedule").insert({
      class_id: slot.class_id, coach_id: slot.coach_id,
      extra_coach_ids: (slot.coach_ids || []).slice(1),
      day_of_week: slot.day_of_week,
      start_time: slot.start_time, end_time: slot.end_time, room: slot.room,
      is_cancelled: slot.is_cancelled, is_recurring: slot.is_recurring,
      training_format: slot.training_format ?? null,
    });
    if (error) {
      showFailureToast({ title: duplicateTitle, error, unchanged: "No copy was made." });
      return;
    }
    await fetchSchedule();
    refreshAfterChange();
    toast({ title: "Slot duplicated" });
  };

  const handleBulkActivate = async () => {
    const title = "Couldn't activate the selected slots";
    if (refusedOffline(title)) return;
    const ids = Array.from(selectedIds);
    const prevSlots = [...recurringSlots];
    setRecurringSlots((prev) => prev.map((s) => (ids.includes(s.id) ? { ...s, is_cancelled: false } : s)));
    const { error } = await supabase.from("class_schedule").update({ is_cancelled: false }).in("id", ids);
    if (error) {
      setRecurringSlots(prevSlots);
      void fetchSchedule();
      showFailureToast({ title, error, unchanged: "Nothing was changed." });
      return;
    }
    setSelectedIds(new Set());
    toast({ title: `${ids.length} slots activated` });
  };

  const handleBulkDeactivate = async () => {
    const title = "Couldn't deactivate the selected slots";
    if (refusedOffline(title)) return;
    const ids = Array.from(selectedIds);
    const prevSlots = [...recurringSlots];
    setRecurringSlots((prev) => prev.map((s) => (ids.includes(s.id) ? { ...s, is_cancelled: true } : s)));
    const { error } = await supabase.from("class_schedule").update({ is_cancelled: true }).in("id", ids);
    if (error) {
      setRecurringSlots(prevSlots);
      void fetchSchedule();
      showFailureToast({ title, error, unchanged: "Nothing was changed." });
      return;
    }
    setSelectedIds(new Set());
    toast({ title: `${ids.length} slots deactivated` });
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    // One reason for every slot, needed when the delete cancels bookings.
    const cancelled = await fetchCancellableBookingCount(ids);
    const reason = await askReason({
      context: "slot",
      title: "DELETE SLOTS",
      description: deleteSlotsDescription(ids.length),
      confirmLabel: "Delete",
      required: cancelled !== 0,
      memberLine: cancelled !== 0 ? MEMBERS_SEE_REASON : null,
    });
    if (!reason) return;
    if (refusedOffline("Couldn't delete the selected slots")) return;
    const prevSlots = [...recurringSlots];
    setRecurringSlots((prev) => prev.filter((s) => !ids.includes(s.id)));
    const { error } = await deleteScheduleSlots(ids, reason);
    if (error) {
      setRecurringSlots(prevSlots);
      void fetchSchedule();
      showFailureToast({ title: "Couldn't delete the selected slots", error, unchanged: "The slots are still on the schedule." });
      return;
    }
    setSelectedIds(new Set());
    if (cancelled === 0) {
      toast({ title: `${ids.length} slots deleted` });
    } else {
      toast({ title: `${ids.length} slots deleted`, description: cancelledBookingsToast(cancelled) });
      void refreshBookingViews();
    }
  };

  return {
    handleSelect,
    openAddDialog, openEditDialog,
    handleSave, handleSaveOverride,
    handleResetToTemplate, handleResetWeekToTemplate,
    handleToggle, setCancelledOnDate, handleDelete, executeDelete, handleDuplicate,
    handleBulkActivate, handleBulkDeactivate, handleBulkDelete,
    /** The reason dialog the cancel and delete actions open - render it once. */
    reasonPrompt,
  };
}
