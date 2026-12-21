import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages, fetchByIdChunks } from "@/lib/supabasePaging";
import { bookingPersonName, childBookingMemberIds, fetchChildBookers } from "@/services/bookings/childBookers";

/**
 * Every booking event (`booking_events`) for the Activity Log's **All** tab, the Bookings tab's
 * numbers and its download. The Bookings tab's own list stays
 * `BookingActivityFeed`, which reads one date range at a time.
 *
 * Reads go through the tables' RLS: an admin, or a moderator holding the Bookings grant.
 */

export const BOOKING_EVENT_LABELS: Record<string, string> = {
  created: "Booking created",
  checked_in: "Checked in",
  marked_absent: "Marked absent",
  cancelled: "Cancelled",
  undo: "Status reversed",
  walk_in: "Walk-in check-in",
  promoted_from_waitlist: "Promoted from waitlist",
  resend_confirmation: "Confirmation resent",
  class_reminder: "Class reminder sent",
  note_updated: "Note updated",
};

export const bookingEventLabel = (eventType: string) =>
  BOOKING_EVENT_LABELS[eventType] ?? eventType.replace(/_/g, " ");

export interface BookingEventLogRow {
  id: string;
  created_at: string;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  note: string | null;
  actor_id: string | null;
  /** The account the booking is for; null for a child's booking. */
  member_user_id: string | null;
  member_name: string;
  member_is_child: boolean;
  /** A child's booking: the child's `members.id` (their Member Detail); null otherwise. */
  member_child_id: string | null;
  class_name: string;
  booking_date: string;
  /** The session the booking is in; null when the booking is gone. */
  session: { date: string; scheduleId: string | null; classId: string | null } | null;
}

interface EventRow {
  id: string;
  booking_id: string;
  actor_id: string | null;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  note: string | null;
  created_at: string;
}

interface BookingRow {
  id: string;
  user_id: string | null;
  member_id: string | null;
  schedule_id: string | null;
  class_id: string | null;
  class_name_snapshot: string | null;
  booking_date: string;
}

/** All booking events, newest first, each with its member and class. */
export async function fetchBookingEventLog(): Promise<BookingEventLogRow[]> {
  const events = await fetchAllPages<EventRow>((from, to) =>
    supabase
      .from("booking_events")
      .select("id, booking_id, actor_id, event_type, from_status, to_status, note, created_at")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  if (events.length === 0) return [];

  const bookingIds = [...new Set(events.map((e) => e.booking_id))];
  const bookings = await fetchByIdChunks<BookingRow>(bookingIds, (chunk) =>
    supabase.from("bookings").select("id, user_id, member_id, schedule_id, class_id, class_name_snapshot, booking_date").in("id", chunk).order("id"),
  );
  const bookingById = new Map(bookings.map((b) => [b.id, b]));
  const children = await fetchChildBookers(childBookingMemberIds(bookings));

  const accountIds = [...new Set(bookings.map((b) => b.user_id).filter((id): id is string => !!id))];
  const accounts = await fetchByIdChunks<{ id: string; full_name: string | null }>(accountIds, (chunk) =>
    supabase.from("users").select("id, full_name").in("id", chunk).order("id"),
  );
  const names = new Map(accounts.map((u) => [u.id, u.full_name ?? "Unknown"]));

  return events.map((e) => {
    const booking = bookingById.get(e.booking_id);
    const person = bookingPersonName(booking, names, children);
    return {
      id: e.id,
      created_at: e.created_at,
      event_type: e.event_type,
      from_status: e.from_status ?? null,
      to_status: e.to_status ?? null,
      note: e.note ?? null,
      actor_id: e.actor_id ?? null,
      member_user_id: booking?.user_id ?? null,
      member_name: person.name,
      member_is_child: person.isChild,
      member_child_id: booking && !booking.user_id ? booking.member_id : null,
      class_name: booking?.class_name_snapshot ?? "Unknown class",
      booking_date: booking?.booking_date ?? "—",
      session: booking ? { date: booking.booking_date, scheduleId: booking.schedule_id, classId: booking.class_id } : null,
    };
  });
}

/** The sentence an entry shows: "Checked in - Adults Gi on 2026-10-29". */
export function bookingEventMessage(row: Pick<BookingEventLogRow, "event_type" | "class_name" | "booking_date" | "note">): string {
  const base = `${bookingEventLabel(row.event_type)} — ${row.class_name} on ${row.booking_date}`;
  return row.note ? `${base} (${row.note})` : base;
}
