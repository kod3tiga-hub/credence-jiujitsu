import { useState } from "react";
import type { ScheduleFormData } from "./ScheduleFormDialog";
import type { DeleteConfirm } from "./scheduleTypes";

/**
 * All transient dialog / confirmation / form state for the Schedule Manager.
 * Pure useState bundle - the action handlers (useScheduleActions) read and drive it.
 */
export function useScheduleDialogs() {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [formData, setFormData] = useState<ScheduleFormData | null>(null);
  const [editingSlotId, setEditingSlotId] = useState<string | undefined>();
  const [overrideDurationWeeks, setOverrideDurationWeeks] = useState(1);

  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirm | null>(null);
  const [editBookingCount, setEditBookingCount] = useState<number | null>(null);

  return {
    dialogOpen, setDialogOpen,
    formData, setFormData,
    editingSlotId, setEditingSlotId,
    overrideDurationWeeks, setOverrideDurationWeeks,
    deleteConfirm, setDeleteConfirm,
    editBookingCount, setEditBookingCount,
  };
}

export type ScheduleDialogsState = ReturnType<typeof useScheduleDialogs>;
