import { useQuery, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { failureResult } from "@/lib/failureMessage";
import { invalidateSpecialClassViews } from "@/services/specialClasses/specialClassAdmin";

/**
 * Guest coaches: a name only, for a class takeover. Not a coach -
 * no `coaches` row, no login, never on the public Coaches page or in Coach Attendance, and never
 * a member (so `fetchNonMemberAccountIds` does not concern them: they have no account).
 *
 * The database keeps the rules (`guest_coaches`, migration `*_guest_coaches`): a name is unique
 * whatever its case and spacing; a rename reaches the guest's upcoming special classes; a remove
 * is refused while one is still to come; DELETE is admin-only.
 */
export interface GuestCoach {
  id: string;
  name: string;
}

export const GUEST_COACHES_KEY = ["admin", "guest-coaches"] as const;

/** How two names are compared - the same rule as `guest_coach_key()` in SQL. */
export const guestCoachKey = (name: string | null | undefined) =>
  (name ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** The list entry a special class's `coach_display` names, if any. */
export const findGuestByName = (guests: GuestCoach[], name: string | null | undefined) => {
  const key = guestCoachKey(name);
  return key ? guests.find((guest) => guestCoachKey(guest.name) === key) ?? null : null;
};

export async function fetchGuestCoaches(): Promise<GuestCoach[]> {
  const { data, error } = await supabase.from("guest_coaches").select("id, name").order("name");
  if (error) throw error;
  return data ?? [];
}

/** The list, for a viewer who may use it (Schedule or Coaches). */
export function useGuestCoaches(enabled = true) {
  return useQuery({ queryKey: GUEST_COACHES_KEY, queryFn: fetchGuestCoaches, enabled, staleTime: 30_000 });
}

export type GuestCoachResult =
  | { success: true; guest: GuestCoach; error?: never; cause?: never }
  | { success: false; error: string; cause?: unknown; guest?: never };

export type GuestCoachWriteResult =
  | { success: true; error?: never; cause?: never }
  | { success: false; error: string; cause?: unknown };

export async function addGuestCoach(name: string): Promise<GuestCoachResult> {
  const { data, error } = await supabase.from("guest_coaches").insert({ name }).select("id, name").single();
  // The database words its own refusals ("… is already on the guest coach list.").
  if (error || !data) return failureResult(error, "Couldn't add the guest coach.");
  return { success: true, guest: data };
}

export async function renameGuestCoach(id: string, name: string): Promise<GuestCoachWriteResult> {
  const { data, error } = await supabase.from("guest_coaches").update({ name }).eq("id", id).select("id");
  if (error) return failureResult(error, "Couldn't rename the guest coach.");
  // RLS skips a row the viewer may not change without an error.
  if (!data || data.length === 0) return { success: false, error: "You don't have permission to rename guest coaches." };
  return { success: true };
}

export async function removeGuestCoach(id: string): Promise<GuestCoachWriteResult> {
  const { data, error } = await supabase.from("guest_coaches").delete().eq("id", id).select("id");
  if (error) return failureResult(error, "Couldn't remove the guest coach.");
  if (!data || data.length === 0) return { success: false, error: "Only an admin can remove a guest coach." };
  return { success: true };
}

/** A rename changes upcoming takeovers, so the schedule views refresh with the list. */
export function invalidateGuestCoachViews(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: GUEST_COACHES_KEY });
  invalidateSpecialClassViews(queryClient);
}

/** The session values `save_session_override` takes. */
export interface TakeoverSession {
  class_id: string;
  coach_ids: string[];
  start_time: string;
  end_time: string;
  room: string | null;
  is_cancelled: boolean;
  training_format: string | null;
}

export interface SetSessionTakeoverInput {
  /** A weekly slot. */
  scheduleId: string;
  date: string;
  /** Set: a Class Takeover by this guest (added to the list the first time). */
  guestName?: string | null;
  /** Set: that date's session values too (e.g. the coach), in the same transaction. */
  session?: TakeoverSession | null;
  /** Remove the takeover on that date (admin only). */
  remove?: boolean;
}

/**
 * One weekly session on one date, in one transaction (`set_session_takeover`): its values, then
 * a guest takeover set or removed. A new takeover is a special class labelled "Class Takeover",
 * titled after the class, and announced by the existing triggers.
 */
export async function setSessionTakeover(input: SetSessionTakeoverInput): Promise<GuestCoachWriteResult> {
  const { error } = await supabase.rpc("set_session_takeover", {
    p_schedule_id: input.scheduleId,
    p_date: input.date,
    p_guest_name: input.guestName ?? undefined,
    p_session: (input.session ?? undefined) as never,
    p_remove: input.remove ?? false,
  });
  if (error) return failureResult(error, "Couldn't change the session.");
  return { success: true };
}
