import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/hooks/use-toast";
import { failureOf, failureResult } from "@/lib/failureMessage";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import {
  invalidateSpecialClassViews,
  removeSpecialClass,
  saveSpecialClass,
  type SaveSpecialClassInput,
} from "@/services/specialClasses/specialClassAdmin";
import { specialKindOf, type SpecialClassRow } from "@/lib/specialClasses";
import { deleteScheduleSlots } from "@/services/schedule/scheduleCancel";
import type { ReasonAnswer } from "@/components/admin/cancelReasons/useReasonPrompt";
import { cancelledBookingsToast } from "./scheduleDeleteCopy";
import { fetchCancellableBookingCount, fetchUpcomingBookingCount } from "./scheduleData";
import type { RemoveSpecialClassTarget } from "./RemoveSpecialClassDialog";
import type { ScheduleSlot, SpecialClassFormContext } from "./scheduleTypes";

interface Params {
  /** Refreshes the template list after a session slot is created or deleted. */
  fetchSchedule: () => Promise<void>;
}

/**
 * Every special-class mutation the Schedule Manager can start. Saving goes through
 * the save_special_class RPC (never a direct insert), and removing follows the kind:
 * a takeover loses only its row, a session of its own loses the slot - which cancels
 * its upcoming bookings, exactly as deleting any slot does.
 */
export function useSpecialClassActions({ fetchSchedule }: Params) {
  const queryClient = useQueryClient();
  const [formContext, setFormContext] = useState<SpecialClassFormContext | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bookingCount, setBookingCount] = useState<number | null>(null);
  const [removeTarget, setRemoveTarget] = useState<RemoveSpecialClassTarget | null>(null);
  /** The slot the pending removal sits on - deleted with it when it owns its session. */
  const [removeTargetScheduleId, setRemoveTargetScheduleId] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  const openForm = useCallback((context: SpecialClassFormContext, slotId?: string | null) => {
    setFormContext(context);
    setFormOpen(true);
    setBookingCount(null);
    // Only an existing session can already hold bookings; a takeover never locks fields.
    if (context.id && context.kind === "session" && slotId) {
      fetchUpcomingBookingCount(slotId, context.sessionDate)
        .then(setBookingCount)
        .catch(() => setBookingCount(null));
    }
  }, []);

  const closeForm = useCallback(() => {
    setFormOpen(false);
    setFormContext(null);
  }, []);

  const save = useCallback(async (input: SaveSpecialClassInput) => {
    if (refusedOffline("Couldn't save the special class")) return;
    setSaving(true);
    const result = await saveSpecialClass(input);
    setSaving(false);
    if (!result.success) {
      showFailureToast({ title: "Couldn't save the special class", error: failureOf(result) });
      return;
    }
    closeForm();
    invalidateSpecialClassViews(queryClient);
    await fetchSchedule();
    toast({ title: input.id ? "Special class updated" : "Special class created" });
  }, [closeForm, fetchSchedule, queryClient]);

  /** Opens the remove dialog, counting the bookings a session delete would cancel. */
  const requestRemove = useCallback(async (row: SpecialClassRow, slot: Pick<ScheduleSlot, "specific_date" | "class_name"> | null) => {
    const kind = specialKindOf(slot);
    setRemoveTargetScheduleId(row.schedule_id);
    setRemoveTarget({
      id: row.id,
      title: row.title,
      sessionDate: row.session_date,
      kind,
      className: slot?.class_name || "",
      bookingCount: kind === "session" ? null : 0,
    });
    if (kind !== "session") return;
    // null = the count could not be read, so the dialog says so without a number.
    const count = await fetchCancellableBookingCount([row.schedule_id]);
    setRemoveTarget((current) =>
      current && current.id === row.id
        ? { ...current, bookingCount: count, countFailed: count === null }
        : current,
    );
  }, []);

  /** `reason`: why the session is deleted, when that cancels bookings. */
  const executeRemove = useCallback(async (scheduleId: string, reason: ReasonAnswer | null = null) => {
    if (!removeTarget) return;
    if (refusedOffline(removeTarget.kind === "session" ? "Couldn't delete the session" : "Couldn't remove the special class")) return;
    setRemoving(true);
    const cancelled = removeTarget.bookingCount;

    const result = removeTarget.kind === "session"
      // Deleting the slot cascades to the special class and cancels its bookings.
      ? await deleteScheduleSlots([scheduleId], reason).then(({ error }) =>
          error
            ? failureResult(error, "Couldn't delete the session.")
            : { success: true as const, error: undefined, cause: undefined })
      : await removeSpecialClass(removeTarget.id);

    setRemoving(false);
    if (!result.success) {
      showFailureToast({ title: removeTarget.kind === "session" ? "Couldn't delete the session" : "Couldn't remove the special class", error: failureOf(result) });
      return;
    }

    setRemoveTarget(null);
    setRemoveTargetScheduleId(null);
    closeForm();
    invalidateSpecialClassViews(queryClient);
    await fetchSchedule();

    if (removeTarget.kind === "session") {
      toast({
        title: "Special class session deleted",
        description: cancelled && cancelled > 0 ? cancelledBookingsToast(cancelled) : undefined,
      });
    } else {
      toast({ title: "Special class removed" });
    }
  }, [closeForm, fetchSchedule, queryClient, removeTarget]);

  return {
    formContext, formOpen, saving, bookingCount,
    openForm, closeForm, save,
    removeTarget, removeTargetScheduleId, removing, requestRemove, executeRemove,
    setRemoveTarget,
  };
}
