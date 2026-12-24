/**
 * Admin writes for special classes. Everything goes through save_special_class()
 * so the slot and its details stand or fall together - never a direct insert.
 */

import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { failureResult } from "@/lib/failureMessage";
import type { SpecialClassRow } from "@/lib/specialClasses";

/** The session fields, for a special class that owns its own one-time session. */
export interface SpecialSessionInput {
  /**
   * The class members book this session as - its rules apply unchanged. NULL = open
   * to every account: no membership, age-group or class-access check and no capacity.
   */
  class_id: string | null;
  start_time: string;
  end_time: string;
  /** First entry is the primary coach, the rest are extra coaches. */
  coach_ids: string[];
  room: string | null;
  training_format: string | null;
}

export interface SpecialDetailsInput {
  label: string;
  title: string;
  coach_display: string | null;
  description: string | null;
  highlights: string[];
  price_label: string | null;
  price_note: string | null;
  poster_url: string | null;
  /** any / adults / kids. Left out = kept on an edit; on a new one the database picks (adults for an open session). */
  age_group?: "any" | "adults" | "kids";
}

export interface SaveSpecialClassInput {
  /** Set when editing an existing special class. */
  id?: string | null;
  /** The weekly slot being taken over, or null for a session of its own. */
  scheduleId?: string | null;
  sessionDate: string;
  session?: SpecialSessionInput | null;
  details: SpecialDetailsInput;
}

// `error?: never` on the success branch is the house pattern: strictNullChecks is off,
// so TypeScript cannot narrow a boolean discriminant.
export type SaveSpecialClassResult =
  | { success: true; id: string; error?: never; cause?: never }
  | { success: false; error: string; cause?: unknown; id?: never };

export async function saveSpecialClass(input: SaveSpecialClassInput): Promise<SaveSpecialClassResult> {
  const { data, error } = await supabase.rpc("save_special_class", {
    p_id: input.id ?? null,
    p_schedule_id: input.scheduleId ?? null,
    p_session_date: input.sessionDate,
    p_session: (input.session ?? {}) as never,
    p_details: input.details as never,
  });
  // The RPC raises with the wording the admin should read, so that is shown as it is (`failureResult`).
  if (error) return failureResult(error, "Couldn't save the special class.");
  return { success: true, id: data as unknown as string };
}

export interface SpecialClassForEdit {
  row: SpecialClassRow;
  schedule: {
    id: string;
    class_id: string | null;
    day_of_week: number;
    specific_date: string | null;
    start_time: string;
    end_time: string;
    room: string | null;
    training_format: string | null;
    coach_id: string | null;
    extra_coach_ids: string[];
    class_name: string;
    is_cancelled: boolean | null;
  };
}

/** One special class with its slot - what the deep link (`?special=<id>`) opens. */
export async function fetchSpecialClassForEdit(id: string): Promise<SpecialClassForEdit | null> {
  const { data, error } = await supabase
    .from("special_classes")
    .select(`
      *,
      schedule:class_schedule!special_classes_schedule_id_fkey(
        id, class_id, day_of_week, specific_date, start_time, end_time, room, training_format,
        coach_id, extra_coach_ids, is_cancelled,
        class:classes!class_schedule_class_id_fkey(name)
      )
    `)
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;

  const raw = data as any;
  if (!raw.schedule) return null;
  return {
    row: raw as SpecialClassRow,
    schedule: {
      id: raw.schedule.id,
      class_id: raw.schedule.class_id,
      day_of_week: raw.schedule.day_of_week,
      specific_date: raw.schedule.specific_date,
      start_time: raw.schedule.start_time,
      end_time: raw.schedule.end_time,
      room: raw.schedule.room,
      training_format: raw.schedule.training_format,
      coach_id: raw.schedule.coach_id,
      extra_coach_ids: (raw.schedule.extra_coach_ids as string[]) || [],
      class_name: raw.schedule.class?.name || "",
      is_cancelled: raw.schedule.is_cancelled,
    },
  };
}

/** Removes a takeover: the weekly session and its bookings are untouched. */
export async function removeSpecialClass(
  id: string,
): Promise<{ success: true; error?: never; cause?: never } | { success: false; error: string; cause?: unknown }> {
  const { error } = await supabase.from("special_classes").delete().eq("id", id);
  if (error) return failureResult(error, "Couldn't remove the special class.");
  return { success: true };
}

/**
 * Every view that shows a special class. The public keys matter as much as the admin
 * ones: `page-section` and `public-schedule` are persisted for 24 h.
 */
export function invalidateSpecialClassViews(queryClient: QueryClient) {
  for (const key of [
    ["admin", "special-classes"],
    ["admin", "schedule-one-time-slots"],
    ["admin", "schedule"],
    ["admin", "bookings"],
    ["special-classes"],
    ["public-schedule"],
    ["member-book-schedule"],
    ["member-schedule"],
    ["schedule"],
    // Each special class carries an announcement item (trg_special_class_announcement, News & Events).
    ["public-announcements"],
    ["admin", "news-items"],
  ]) {
    queryClient.invalidateQueries({ queryKey: key });
  }
}
