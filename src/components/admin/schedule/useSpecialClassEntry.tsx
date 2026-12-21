import { parseSpecialAgeGroup } from "@/lib/classEligibility";
import { useCallback } from "react";
import { toast } from "@/hooks/use-toast";
import { fetchSpecialClassForEdit } from "@/services/specialClasses/specialClassAdmin";
import { jakartaNowHHMM, nextSessionDate, type SpecialClassRow } from "@/lib/specialClasses";
import { todayJakartaYmd } from "@/lib/format";
import { formatTime } from "./schedule-utils";
import { useSpecialClassActions } from "./useSpecialClassActions";
import SpecialClassDialog from "./SpecialClassDialog";
import RemoveSpecialClassDialog from "./RemoveSpecialClassDialog";
import type { ScheduleFormData } from "./ScheduleFormDialog";
import type { ClassOption, CoachOption, ScheduleSlot, WeekDate } from "./scheduleTypes";

interface Params {
  fetchSchedule: () => Promise<void>;
  classes: ClassOption[];
  coaches: CoachOption[];
  /** Removing a special class is admin-only, like every delete. */
  canRemove: boolean;
  todayIso: string;
  /** The slot a takeover sits on, for "Edit session" inside the special form. */
  findSlot: (scheduleId: string) => ScheduleSlot | undefined;
  /** Opens the regular schedule form on that slot. */
  onEditSession: (slot: ScheduleSlot) => void;
}

/**
 * The Special Class entry points the Schedule Manager and the Bookings page share:
 * opening a special class by id, turning the schedule form's "Special Class" choice
 * into a takeover or a session of its own, removing one, and the two dialogs.
 */
export function useSpecialClassEntry({
  fetchSchedule, classes, coaches, canRemove, todayIso, findSlot, onEditSession,
}: Params) {
  const specials = useSpecialClassActions({ fetchSchedule });

  const openSpecialById = useCallback(async (id: string, onLoaded?: (sessionDate: string) => void) => {
    const loaded = await fetchSpecialClassForEdit(id);
    if (!loaded) {
      toast({ title: "Error", description: "That special class no longer exists.", variant: "destructive" });
      return;
    }
    const { row, schedule } = loaded;
    const kind = schedule.specific_date ? "session" : "takeover";
    onLoaded?.(row.session_date);
    specials.openForm({
      id: row.id,
      kind,
      sessionDate: row.session_date,
      // Kept for both kinds: Remove needs the slot, and a session's own slot is the one to delete.
      scheduleId: schedule.id,
      className: schedule.class_name,
      takeoverInfo: kind === "takeover"
        ? {
            className: schedule.class_name,
            startTime: formatTime(schedule.start_time),
            endTime: formatTime(schedule.end_time),
            coachName: "",
          }
        : undefined,
      session: kind === "session"
        ? {
            class_id: schedule.class_id,
            start_time: formatTime(schedule.start_time),
            end_time: formatTime(schedule.end_time),
            coach_ids: [schedule.coach_id, ...schedule.extra_coach_ids].filter(Boolean) as string[],
            room: schedule.room || "",
            training_format: schedule.training_format,
          }
        : undefined,
      details: {
        label: row.label,
        title: row.title,
        coach_display: row.coach_display || "",
        description: row.description || "",
        highlights: row.highlights || [],
        price_label: row.price_label || "",
        price_note: row.price_note || "",
        poster_url: row.poster_url || "",
        age_group: parseSpecialAgeGroup(row.age_group),
      },
      isPast: row.session_date < todayIso,
    }, schedule.id);
  }, [specials, todayIso]);

  /**
   * "Special Class" in the class list. From an empty cell it makes a session of its own;
   * from an existing weekly card on a date it takes that session over on that date.
   * The caller has already closed the schedule form.
   */
  const chooseSpecial = useCallback(({
    form, editedSlot, isWeekMode, weekDates, specialClasses,
  }: {
    form: ScheduleFormData;
    editedSlot: ScheduleSlot | null | undefined;
    isWeekMode: boolean;
    weekDates: WeekDate[];
    specialClasses: SpecialClassRow[];
  }) => {
    if (editedSlot) {
      const dateStr = weekDates.find((wd) => wd.dow === editedSlot.day_of_week)?.dateStr;
      if (!dateStr) return;
      const scheduleId = editedSlot.original_schedule_id ?? editedSlot.id;
      const existing = specialClasses.find(
        (row) => row.schedule_id === scheduleId && row.session_date === dateStr,
      );
      if (existing) {
        void openSpecialById(existing.id);
        return;
      }
      specials.openForm({
        kind: "takeover",
        sessionDate: dateStr,
        scheduleId,
        className: editedSlot.class_name,
        takeoverInfo: {
          className: editedSlot.class_name,
          startTime: formatTime(editedSlot.start_time),
          endTime: formatTime(editedSlot.end_time),
          coachName: editedSlot.coach_names?.join(" · ") || editedSlot.coach_name || "",
        },
      });
      return;
    }

    // A cell in the template carries no date, so it becomes the next time that weekday comes round.
    const dateStr = isWeekMode
      ? weekDates.find((wd) => wd.dow === form.day_of_week)?.dateStr
      : nextSessionDate(form.day_of_week, form.start_time, todayJakartaYmd(), jakartaNowHHMM());
    if (!dateStr) return;
    specials.openForm({
      kind: "session",
      sessionDate: dateStr,
      fromTemplate: !isWeekMode,
      session: {
        class_id: form.class_id,
        start_time: form.start_time,
        end_time: form.end_time,
        coach_ids: form.coach_ids,
        room: form.room,
        training_format: form.training_format ?? null,
      },
    });
  }, [openSpecialById, specials]);

  const requestRemoveSpecial = useCallback((row: SpecialClassRow, slot: ScheduleSlot | null) => {
    void specials.requestRemove(row, slot);
  }, [specials]);

  const dialogs = (
    <>
      <SpecialClassDialog
        open={specials.formOpen}
        onOpenChange={(open) => { if (!open) specials.closeForm(); }}
        context={specials.formContext}
        classes={classes}
        coaches={coaches}
        bookingCount={specials.bookingCount}
        saving={specials.saving}
        canRemove={canRemove}
        onSave={specials.save}
        onRemove={() => {
          const context = specials.formContext;
          if (!context?.id || !context.scheduleId) return;
          // Built from the form's own context, so it works even before the week's
          // special-class list has arrived (a deep link jumps weeks).
          requestRemoveSpecial(
            {
              id: context.id,
              schedule_id: context.scheduleId,
              session_date: context.sessionDate,
              label: context.details?.label || "",
              title: context.details?.title || "",
              coach_display: null,
              description: null,
              highlights: [],
              price_label: null,
              price_note: null,
              poster_url: null,
            },
            { specific_date: context.kind === "session" ? context.sessionDate : null, class_name: context.className || context.takeoverInfo?.className || "" } as ScheduleSlot,
          );
        }}
        onEditSession={
          specials.formContext?.kind === "takeover" && specials.formContext.scheduleId
            ? () => {
                const slot = findSlot(specials.formContext!.scheduleId!);
                if (!slot) return;
                specials.closeForm();
                onEditSession(slot);
              }
            : undefined
        }
      />

      <RemoveSpecialClassDialog
        target={specials.removeTarget}
        removing={specials.removing}
        onOpenChange={(open) => { if (!open && !specials.removing) specials.setRemoveTarget(null); }}
        onConfirm={(reason) => {
          if (specials.removeTargetScheduleId) void specials.executeRemove(specials.removeTargetScheduleId, reason);
        }}
      />
    </>
  );

  return { specials, openSpecialById, chooseSpecial, requestRemoveSpecial, dialogs };
}

/**
 * Whether the schedule form's class list offers "Special Class": adding in either
 * mode, or editing a weekly card on a date (which becomes a takeover of that date).
 * An added override cannot carry one, and a one-time class is a session of its own.
 */
export function canChooseSpecialFor({
  formDateIsPast, editingSlotId, isWeekMode, slots,
}: {
  formDateIsPast: boolean;
  editingSlotId: string | undefined;
  isWeekMode: boolean;
  slots: ScheduleSlot[];
}): boolean {
  if (formDateIsPast) return false;
  if (!editingSlotId) return true;
  if (!isWeekMode || editingSlotId.startsWith("override-")) return false;
  const slot = slots.find((item) => item.id === editingSlotId);
  return !!slot && !slot.specific_date;
}
