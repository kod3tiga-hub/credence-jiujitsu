import { supabase } from "@/integrations/supabase/client";
import { reasonArgs, type CancelChoice } from "@/lib/cancelReasons";

/**
 * The schedule's cancel and delete writes. Each takes the reason the admin
 * picked - a listed one or Other - and the note; the database copies the text onto the record and the
 * cancelled bookings. Cancelling a date always needs one; a delete needs one when it cancels bookings
 * (the delete trigger refuses otherwise), so no page deletes a `class_schedule` or `classes` row itself.
 */
export interface CancelReasonInput {
  choice: CancelChoice | null;
  note: string;
}

const args = (reason: CancelReasonInput | null | undefined) => reasonArgs(reason?.choice ?? null, reason?.note ?? "");

/**
 * CANCEL THIS DATE: one session on one date. A weekly slot gets a cancelling override (or `overrideId`,
 * its change for that date, is switched off); a one-date class is switched off itself. Returns the
 * bookings it cancelled.
 */
export async function cancelSessionDate(input: {
  scheduleId: string | null;
  date: string;
  overrideId?: string | null;
  reason: CancelReasonInput;
}) {
  return supabase.rpc("cancel_session_date", {
    p_schedule_id: input.scheduleId,
    p_date: input.date,
    p_override_id: input.overrideId ?? undefined,
    ...args(input.reason),
  });
}

/** Deletes schedule slots (admin only); `reason` is needed when that cancels bookings. Returns the slots deleted. */
export async function deleteScheduleSlots(ids: string[], reason?: CancelReasonInput | null) {
  return supabase.rpc("admin_delete_schedule_slots", { p_ids: ids, ...args(reason) });
}

/** DELETE CLASS: the class and its slots (admin only); `reason` is needed when that cancels bookings. */
export async function deleteClass(classId: string, reason?: CancelReasonInput | null) {
  return supabase.rpc("admin_delete_class", { p_class_id: classId, ...args(reason) });
}

/** The reason fields a replaced slot travels with to `save_schedule_moves` (REPLACE SLOT). */
export function replacedSlotReason(reason: CancelReasonInput | null | undefined) {
  const a = args(reason);
  return { reason_id: a.p_reason_id, reason: a.p_reason, note: a.p_note };
}
