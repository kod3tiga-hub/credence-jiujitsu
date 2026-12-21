import { supabase } from "@/integrations/supabase/client";
import { sanitizeText } from "@/lib/sanitize";
import { failureResult, failureSentence } from "@/lib/failureMessage";
import { answerLost } from "@/lib/recoveryHelp";
import { reportActionDone, reportActionFailure } from "@/lib/failureLog";
import { bookingDateLabel, todayJakartaYmd } from "@/lib/format";
import { displayMembership, isVisitPass, upcomingMemberships } from "@/lib/membershipStatus";
import type { AdminBookingRefusal } from "@/lib/adminBookingEligibility";
import type { CancelChoice } from "@/lib/cancelReasons";
import { fillTemplate, renderAutomation } from "@/lib/automationTemplates";
import type { CoachSession } from "@/lib/sessionCoach";
import { getCoachSessionHistory } from "@/services/coaches/coachSessions";
import { fetchChildBookers, type ChildBooker } from "@/services/bookings/childBookers";

export interface BookingEvent {
  id: string;
  booking_id: string;
  actor_id: string;
  actor_name: string;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  note: string | null;
  created_at: string;
}

export interface BookingNotification {
  id: string;
  title: string;
  message: string;
  created_at: string;
}

export async function getBookingNotifications(
  userId: string,
  from: string,
  to: string,
): Promise<{ data: BookingNotification[] } | { error: string; cause?: unknown }> {
  const { data, error } = await supabase
    .from("notifications")
    .select("id, title, message, created_at")
    .eq("user_id", userId)
    .gte("created_at", from)
    .lte("created_at", to)
    .order("created_at", { ascending: true });
  if (error) return { error: failureSentence(error, "Couldn't load the notifications for this booking."), cause: error };
  return { data: (data || []) as BookingNotification[] };
}

export async function getBookingEvents(
  bookingId: string,
): Promise<{ data: BookingEvent[] } | { error: string; cause?: unknown }> {
  const { data: events, error: eventsError } = await supabase
    .from("booking_events")
    .select("id, booking_id, actor_id, event_type, from_status, to_status, note, created_at")
    .eq("booking_id", bookingId)
    .order("created_at", { ascending: true });

  if (eventsError) return { error: failureSentence(eventsError, "Couldn't load this booking's history."), cause: eventsError };
  if (!events || events.length === 0) return { data: [] };

  const actorIds: string[] = [...new Set<string>(events.map((e: any) => e.actor_id))];

  const { data: users } = await supabase
    .from("users")
    .select("id, full_name")
    .in("id", actorIds);

  const nameMap: Record<string, string> = {};
  if (users) {
    for (const u of users) nameMap[u.id] = u.full_name ?? "Unknown";
  }

  const data: BookingEvent[] = events.map((e: any) => ({
    id: e.id,
    booking_id: e.booking_id,
    actor_id: e.actor_id,
    actor_name: nameMap[e.actor_id] ?? "Unknown",
    event_type: e.event_type,
    from_status: e.from_status ?? null,
    to_status: e.to_status ?? null,
    note: e.note ?? null,
    created_at: e.created_at,
  }));

  return { data };
}

/**
 * The staff path for a booking's status other than a cancel (check in, mark absent, undo). The
 * `admin_set_booking_status` RPC writes the status and its `booking_events` row in one
 * statement, so a failure never leaves one without the other. Returns the ids that
 * actually changed - a booking already in `status` (or not in `onlyFrom`) is skipped.
 */
export async function setBookingStatus(
  bookingIds: string[],
  status: "attended" | "no_show" | "confirmed",
  options: { onlyFrom?: string; note?: string } = {},
): Promise<{ success: true; changedIds: string[] } | { success: false; error: string; cause?: unknown }> {
  if (!bookingIds.length) return { success: true, changedIds: [] };
  const { data, error } = await supabase.rpc("admin_set_booking_status", {
    p_booking_ids: bookingIds,
    p_status: status,
    p_only_from: options.onlyFrom,
    p_note: options.note,
  });
  if (error) return failureResult(error, "Couldn't change the booking status.");
  return { success: true, changedIds: data ?? [] };
}

/**
 * Cancel one booking with a reason: a listed reason or Other (text +
 * kind), and an optional note the member also reads. `admin_cancel_bookings` refuses a cancel with
 * no reason, decides late itself (Member asked within 4 hours of the start) and writes the history
 * row; the member and the staff are told by the database (`trg_notify_booking_cancelled`,
 * `trg_admin_notify_booking_cancelled`) - the page sends nothing itself.
 */
export async function cancelBooking(
  bookingId: string,
  choice: CancelChoice,
  note?: string,
): Promise<{ success: true } | { success: false; error: string; cause?: unknown }> {
  const cleanNote = note?.trim() ? sanitizeText(note.trim()) : undefined;
  const { data, error } = await supabase.rpc(
    "admin_cancel_bookings",
    "reasonId" in choice
      ? { p_booking_ids: [bookingId], p_reason_id: choice.reasonId, p_note: cleanNote }
      : { p_booking_ids: [bookingId], p_reason: sanitizeText(choice.other.trim()), p_kind: choice.kind, p_note: cleanNote },
  );
  if (error) return failureResult(error, "Couldn't cancel the booking.");
  if (!data?.length) return { success: false, error: "Booking is already cancelled" };
  return { success: true };
}

export async function resendConfirmation(
  bookingId: string,
  _adminId: string,
): Promise<{ success: true } | { success: false; error: string; cause?: unknown }> {
  // Server side (admin_resend_booking_confirmation): the Booked by the Academy template, a child's
  // booking to its guardians, and the booking_events row in one transaction.
  const { error } = await (supabase as any).rpc("admin_resend_booking_confirmation", { p_booking_id: bookingId });
  if (error) return failureResult(error, "Couldn't resend the confirmation.");
  return { success: true };
}

export interface CoachQuickView {
  id: string;
  full_name: string;
  title: string | null;
  belt_rank: string | null;
  experience_years: number | null;
  photo_url: string | null;       // circular avatar
  profile_image: string | null;   // rectangular website photo
  specializations: string[] | null;
  slug: string | null;
  is_active: boolean;
}

export interface CoachScheduleSlot {
  day_of_week: number;
  start_time: string;
  class_name: string;
  class_type: string | null;
  card_dot_color: string | null;
  card_border_color: string | null;
  capacity: number | null;
}

export async function getCoachQuickView(coachName: string): Promise<CoachQuickView | null> {
  const { data, error } = await supabase
    .from("coaches")
    .select("id, full_name, title, belt_rank, experience_years, photo_url, profile_image, specializations, slug, is_active")
    .ilike("full_name", coachName)
    .maybeSingle();
  if (error || !data) return null;
  return data as unknown as CoachQuickView;
}

export async function getCoachSchedule(coachId: string): Promise<CoachScheduleSlot[]> {
  const { data, error } = await supabase
    .from("class_schedule")
    .select("day_of_week, start_time, class:classes!class_schedule_class_id_fkey(name, class_type, card_dot_color, card_border_color, max_capacity, capacity)")
    .eq("coach_id", coachId)
    // A weekly list, so one-time sessions (special classes) stay out of it.
    .is("specific_date", null)
    .eq("is_cancelled", false)
    .order("day_of_week")
    .order("start_time");
  if (error || !data) return [];
  return (data as any[]).map((r) => ({
    day_of_week: r.day_of_week,
    start_time: typeof r.start_time === "string" ? r.start_time.slice(0, 5) : "",
    class_name: r.class?.name ?? "Class",
    class_type: r.class?.class_type ?? null,
    card_dot_color: r.class?.card_dot_color ?? null,
    card_border_color: r.class?.card_border_color ?? null,
    capacity: r.class?.max_capacity ?? r.class?.capacity ?? null,
  }));
}

export type CoachPreviousClass = CoachSession;

/**
 * The coach's latest past sessions - the ones they were the session coach of
 * (src/lib/sessionCoach.ts). Throws on a failed read, so Coach
 * Detail can tell a load failure from "No activity recorded yet".
 */
export async function getCoachPreviousClasses(coachId: string, limit = 5): Promise<CoachPreviousClass[]> {
  return (await getCoachSessionHistory(coachId)).slice(0, limit);
}

export interface MemberQuickView {
  full_name: string | null;
  email: string;
  phone: string | null;
  profile_photo_url: string | null;
  belt_rank: string | null;
  belt_stripes: number | null;
  join_date: string | null;
  membership_plan: string | null;
  membership_status: string | null;
  membership_expires: string | null;
  sessions_used: number | null;
  sessions_remaining: number | null;
  expiry_warning: boolean;
  /** A child member (no login): shown with `ChildChip` and the guardian, Full profile at `/admin/members/<members.id>`. */
  is_child?: boolean;
  guardian_name?: string | null;
  guardian_account_id?: string | null;
  recent_bookings: {
    class_name: string;
    booking_date: string;
    /** The weekly or one-time slot, to open that session; null when the slot is gone. */
    schedule_id: string | null;
    status: string;
    class_type: string | null;
    card_border_color: string | null;
  }[];
}

export async function bulkCheckIn(
  bookingIds: string[],
): Promise<{ success: true; count: number } | { success: false; error: string; cause?: unknown }> {
  // Only confirmed bookings are checked in - attended / no-show rows are left untouched.
  const result = await setBookingStatus(bookingIds, "attended", {
    onlyFrom: "confirmed",
    note: "Bulk check-in by admin",
  });
  if ("error" in result) return { success: false, error: result.error, cause: result.cause };
  await notifyBookingStatus(result.changedIds, "booking_checked_in");
  return { success: true, count: result.changedIds.length };
}

/** The admin-edited templates for a staff status change, with the text sent before they existed. */
const BOOKING_STATUS_TEMPLATES = {
  booking_checked_in: { title: "Checked In", message: "You’ve been checked in for {{class}} on {{date}}." },
  booking_marked_absent: { title: "Marked absent", message: "You were marked absent for {{class}} on {{date}}." },
  booking_restored: { title: "Booking updated", message: "Your booking for {{class}} on {{date}} has been restored to confirmed." },
} as const;

export type BookingStatusTemplate = keyof typeof BOOKING_STATUS_TEMPLATES;

/**
 * Tell each member about a status change an admin made (Checked In / Marked Absent /
 * Booking Restored), with that template from Auto Notifications. Called after the change
 * is saved, so a failed notification never turns a saved change into an error.
 */
export async function notifyBookingStatus(bookingIds: string[], key: BookingStatusTemplate): Promise<void> {
  if (!bookingIds.length) return;
  try {
    const { data: bookingInfos } = await supabase
      .from("bookings")
      .select("user_id, class_name_snapshot, booking_date")
      .in("id", bookingIds);
    if (!bookingInfos?.length) return;

    const template = await renderAutomation(key, {}, BOOKING_STATUS_TEMPLATES[key]);
    if (!template.enabled) return;

    const notifications = bookingInfos.filter((b) => b.user_id).map((b) => {
      const vars = { class: b.class_name_snapshot ?? "your class", date: bookingDateLabel(b.booking_date) };
      return {
        user_id: b.user_id,
        title: fillTemplate(template.title, vars),
        message: fillTemplate(template.message, vars),
        category: "booking_changes",
        automation_key: key,
      };
    });
    if (notifications.length > 0) await supabase.from("notifications").insert(notifications);
  } catch {
    /* the status change stands */
  }
}

export async function updateBookingNote(
  bookingId: string,
  note: string,
  adminId: string,
): Promise<{ success: true } | { success: false; error: string; cause?: unknown }> {
  try {
    const { error: updateError } = await supabase
      .from("bookings")
      .update({ notes: sanitizeText(note), updated_at: new Date().toISOString() } as any)
      .eq("id", bookingId);

    if (updateError) return failureResult(updateError, "Couldn't save the note.");

    const { error: eventError } = await supabase
      .from("booking_events")
      .insert({
        booking_id: bookingId,
        actor_id: adminId,
        event_type: "note_updated",
        from_status: null,
        to_status: null,
        note,
      });

    if (eventError) console.error("booking_events insert failed:", eventError.message);

    return { success: true };
  } catch (err: any) {
    return failureResult(err, "Couldn't save the note.");
  }
}

export async function sendClassReminder(
  scheduleId: string,
  bookingDate: string,
  _adminId: string,
): Promise<{ success: true; count: number } | { success: false; error: string; cause?: unknown }> {
  // Server side (admin_send_class_reminder): the Class Reminder template from Auto Notifications,
  // a child's booking to its guardians - one child's failure does not stop the batch - and a
  // booking_events row per booking, in one transaction.
  const { data, error } = await (supabase as any).rpc("admin_send_class_reminder", {
    p_schedule_id: scheduleId,
    p_date: bookingDate,
  });
  if (error) return failureResult(error, "Couldn't send the reminder.");
  const count = Number(data) || 0;
  if (count === 0) return { success: false, error: "No confirmed bookings to remind" };
  return { success: true, count };
}

/**
 * Why `admin_booking_refusal` refuses staff booking a person into
 * a session: a child with no verified guardian link, no usable package, a class outside the
 * package, or a class whose own age range or gender rule (Class Manager → Who can join)
 * does not fit them. The Book
 * Members dialog shows them as the tooltip of a greyed reason.
 */
export const SERVER_ADMIN_BOOKING_MESSAGES = {
  guardian_not_verified: "Verify the guardian link first.",
  no_package: "This member has no active package for that date.",
  not_in_package: "This class isn't in this member's package.",
  no_visits: "This member's Visit Pass has no visits left.",
  pass_ends: "This member's Visit Pass ends before that date.",
  class_not_for_them: "This class isn't open to this member: check its age range and gender in Class Manager.",
} as const satisfies Record<AdminBookingRefusal, string>;

export type { AdminBookingRefusal };

export interface RecurringBookingResult {
  total_created: number;
  total_skipped: number;
  /** Skipped because the class is outside the member's package (part of `total_skipped`). */
  total_not_in_package: number;
  /** Skipped because the class's age range or gender rule does not fit them (part of `total_skipped`). */
  total_class_fit: number;
  /** Skipped because the member has no usable package on that date (part of `total_skipped`). */
  total_no_package: number;
  /** Skipped: a child member with no verified guardian link (part of `total_skipped`). */
  total_guardian: number;
  /** Skipped: already booked into that session on that date (part of `total_skipped`). */
  total_duplicate: number;
  /** Skipped: the class was full and capacity was not overridden (part of `total_skipped`). */
  total_full: number;
  dates: Array<{ date: string; created: number; skipped: number }>;
}

const BOOK_UNCLEAR = "We didn't hear back, so some of these bookings may have been made. Check the Bookings list before trying again.";

/**
 * The one admin booking path: the Book Members dialog books accounts (`user_ids`) and child members
 * with no own login (`member_ids`), on one date (`week_count: 1`) or weekly. The
 * `admin_book_sessions` RPC owns the permission check,
 * `admin_booking_refusal` for each person and date, the duplicate and capacity guards (0 =
 * unlimited), and the `booking_events` 'created' row - callers never insert into `bookings` or
 * `booking_events` themselves. A skipped person-date is counted in `total_skipped` and in the total
 * that says why.
 *
 * The class and the coach / class / time snapshots are left to the database (the slot, then
 * fn_populate_booking_snapshots per booked date) - a value sent here would be stamped on every
 * week.
 */
export async function adminBookMembers(params: {
  schedule_id: string;
  start_date: string;
  week_count: number;
  user_ids: string[];
  member_ids?: string[];
  capacity_override: boolean;
}): Promise<{ data: RecurringBookingResult } | { error: string; cause?: unknown }> {
  // The failure log: once per session until a try books; our own
  // refusals (`reportActionFailure`) are left out.
  const target = `${params.schedule_id}|${params.start_date}`;
  try {
    const { data, error } = await supabase.rpc("admin_book_sessions", {
      p_schedule_id:       params.schedule_id,
      p_start_date:        params.start_date,
      p_week_count:        params.week_count,
      p_user_ids:          params.user_ids,
      p_member_ids:        params.member_ids ?? [],
      p_capacity_override: params.capacity_override,
    });
    if (error) {
      // A lost answer may have booked some people already - say so rather than "nothing".
      const fallback = answerLost(error) ? BOOK_UNCLEAR : "Nothing was booked.";
      reportActionFailure("admin.book-members", target, error);
      return { error: failureSentence(error, fallback), cause: error };
    }
    reportActionDone("admin.book-members", target);
    // The RPC returns jsonb, typed as Json; its shape is the function's own contract.
    return { data: data as unknown as RecurringBookingResult };
  } catch (err: any) {
    reportActionFailure("admin.book-members", target, err);
    return { error: failureSentence(err, BOOK_UNCLEAR), cause: err };
  }
}

/**
 * The Bookings member drawer. `target` is an account id, or `{ memberId }` for a child member,
 * who has no account: the child's own profile, packages and bookings (`member_id`), and the
 * guardian.
 */
export async function getMemberQuickView(
  target: string | { memberId: string },
): Promise<{ data: MemberQuickView } | { error: string; cause?: unknown }> {
  const childId = typeof target === "string" ? null : target.memberId;
  const ownerColumn = childId ? "member_id" : "user_id";
  const ownerId = childId ?? (target as string);

  // Step 1 - profile (an account's, or a child member's with the guardian)
  let user: { full_name: string | null; email: string; phone: string | null; profile_photo_url?: string | null; belt_rank?: string | null; belt_stripes?: number | null; created_at?: string | null } | null = null;
  let child: Pick<MemberQuickView, "is_child" | "guardian_name" | "guardian_account_id"> = {};
  if (childId) {
    const { data: member, error: memberError } = await supabase
      .from("members")
      .select("full_name, profile_photo_url, belt_rank, belt_stripes, joined_at, created_at")
      .eq("id", childId)
      .maybeSingle();
    if (memberError || !member) {
      return memberError ? { error: failureSentence(memberError, "Couldn't load this member."), cause: memberError } : { error: "Member not found" };
    }
    let guardian: ChildBooker | undefined;
    try {
      guardian = (await fetchChildBookers([childId])).get(childId);
    } catch (err) {
      return { error: failureSentence(err, "Couldn't load this member."), cause: err };
    }
    user = { ...member, email: "", phone: null, created_at: member.joined_at ?? member.created_at };
    child = { is_child: true, guardian_name: guardian?.guardianName ?? null, guardian_account_id: guardian?.guardianAccountId ?? null };
  } else {
    const { data, error: userError } = await supabase
      .from("users")
      .select("full_name, email, phone, profile_photo_url, belt_rank, belt_stripes, created_at")
      .eq("id", ownerId)
      .single();
    if (userError || !data) {
      return userError ? { error: failureSentence(userError, "Couldn't load this member."), cause: userError } : { error: "Member not found" };
    }
    user = data;
  }

  // Step 2 - memberships with plan, most recent first; prefer active
  const { data: memberships, error: memError } = await supabase
    .from("user_memberships")
    .select(
      "status, start_date, end_date, bookings_remaining, membership_plans!user_memberships_plan_id_fkey(name, plan_type)",
    )
    .eq(ownerColumn, ownerId)
    .order("created_at", { ascending: false });

  if (memError) return { error: failureSentence(memError, "Couldn't load this member's packages."), cause: memError };

  // The package running today - a renewal paid ahead is the newest row but not the current one.
  const rows = (memberships ?? []).map((m) => ({ ...m, plan: m.membership_plans as { plan_type: string | null } | null }));
  const membership = displayMembership(rows) ?? rows[0] ?? null;

  const plan = membership
    ? (membership.membership_plans as { name: string; plan_type: string | null } | null)
    : null;

  // Step 3 - expiry warning: active monthly plan expiring within 7 days, unless a renewal is already paid
  let expiry_warning = false;
  if (
    membership?.status === "active" &&
    !isVisitPass(plan) &&
    membership.end_date &&
    upcomingMemberships(rows).length === 0
  ) {
    const warningCutoff = new Date();
    warningCutoff.setDate(warningCutoff.getDate() + 7);
    expiry_warning = new Date(membership.end_date) <= warningCutoff;
  }

  // Step 4 - last 5 bookings
  const { data: bookings, error: bookingsError } = await supabase
    .from("bookings")
    .select("class_name_snapshot, booking_date, schedule_id, status, schedule:class_schedule!bookings_schedule_id_fkey(class:classes!class_schedule_class_id_fkey(class_type, card_border_color))")
    .eq(ownerColumn, ownerId)
    .order("booking_date", { ascending: false })
    .limit(5);

  if (bookingsError) return { error: failureSentence(bookingsError, "Couldn't load this member's bookings."), cause: bookingsError };

  const recent_bookings = (bookings ?? []).map((b: any) => ({
    class_name: b.class_name_snapshot ?? "Unknown class",
    booking_date: b.booking_date ?? "",
    schedule_id: b.schedule_id ?? null,
    status: b.status ?? "unknown",
    class_type: b.schedule?.class?.class_type ?? null,
    card_border_color: b.schedule?.class?.card_border_color ?? null,
  }));

  return {
    data: {
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      profile_photo_url: (user as any).profile_photo_url ?? null,
      belt_rank: (user as any).belt_rank ?? null,
      belt_stripes: (user as any).belt_stripes ?? null,
      join_date: (user as any).created_at ?? null,
      membership_plan: plan?.name ?? null,
      membership_status: membership?.status ?? null,
      membership_expires: membership?.end_date ?? null,
      sessions_used: null,
      sessions_remaining: membership?.bookings_remaining ?? null,
      expiry_warning,
      ...child,
      recent_bookings,
    },
  };
}
