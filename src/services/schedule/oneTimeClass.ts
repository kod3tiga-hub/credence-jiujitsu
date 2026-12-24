import { supabase } from "@/integrations/supabase/client";
import { failureResult } from "@/lib/failureMessage";
import { parseYmd } from "@/lib/format";
import type { TrainingFormat } from "@/lib/scheduleClassColors";

/**
 * A class added for one date only: a `class_schedule` row with `specific_date`, a real class and no
 * `special_classes` row. Members and admins book it like any session; it is not a special class, so
 * there is no announcement.
 *
 * A special class's own session is still written only through save_special_class. The database
 * derives `day_of_week` from the date (trg_normalize_one_time_slot) and refuses a second live
 * one-time class at the same minute; both are set here too.
 *
 * Switching one off cancels that date's bookings and needs a reason: `cancelReason` is the picked
 * reason's text (or Other's), copied as `cancellation_reason`; the database refuses the switch
 * without one.
 */
export interface OneTimeClassInput {
  /** Set to update that one-time slot; omitted to create one. */
  id?: string;
  date: string;
  class_id: string;
  coach_ids: string[];
  start_time: string;
  end_time: string;
  room: string;
  is_cancelled: boolean;
  training_format: TrainingFormat;
  /** Why it is switched off (session reason list or Other) and the optional note. */
  cancelReason?: string | null;
  cancelNote?: string | null;
}

export type OneTimeClassResult = { success: true; id: string; cause?: never } | { success: false; error: string; cause?: unknown };

export async function saveOneTimeClass(input: OneTimeClassInput): Promise<OneTimeClassResult> {
  if (input.end_time <= input.start_time) {
    return { success: false, error: "The end time must be later than the start time." };
  }
  const payload = {
    class_id: input.class_id,
    coach_id: input.coach_ids[0] || null,
    extra_coach_ids: input.coach_ids.slice(1),
    specific_date: input.date,
    day_of_week: parseYmd(input.date).getDay(),
    start_time: input.start_time,
    end_time: input.end_time,
    room: input.room || null,
    is_cancelled: input.is_cancelled,
    is_recurring: false,
    training_format: input.training_format ?? null,
    ...(input.cancelReason ? { cancellation_reason: input.cancelReason, cancel_note: input.cancelNote?.trim() || null } : {}),
  };

  const { data, error } = input.id
    ? await supabase.from("class_schedule").update(payload).eq("id", input.id).select("id").single()
    : await supabase.from("class_schedule").insert(payload).select("id").single();

  if (error || !data) {
    return failureResult(error, "Couldn't save the class.");
  }
  return { success: true, id: data.id };
}
