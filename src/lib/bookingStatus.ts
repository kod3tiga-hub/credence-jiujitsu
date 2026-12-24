import type { StatusTone } from "@/lib/statusTone";

/**
 * The tone of a booking's raw `bookings.status` (`src/lib/statusTone.ts`): colour = who acts
 * next. A confirmed booking waits on nobody yet, so it is grey; attending is done; a no-show
 * or a cancellation has stopped. Admin and portal share this - the words stay with each
 * screen (`statusLabel()` in Bookings, the portal's own labels).
 */
export function bookingStatusTone(status: string | null | undefined): StatusTone {
  switch ((status || "confirmed").toLowerCase().trim()) {
    case "attended":
      return "success";
    case "no_show":
    case "cancelled":
      return "error";
    default:
      return "neutral";
  }
}

/** The portal's booking labels (`bookingStatusLabel()` in `services/portal/memberTraining.ts`). */
export type BookingStatusLabel = "Attended" | "Cancelled" | "No Show" | "Confirmed";

/** The tone of a portal booking label - the same rule as `bookingStatusTone()`. */
export function bookingLabelTone(label: string): StatusTone {
  if (label === "Attended") return "success";
  if (label === "Cancelled" || label === "No Show") return "error";
  return "neutral";
}

/**
 * The cancel columns (`late_cancel`, `cancel_reason`, `cancel_kind`, `cancel_note`, `cancelled_at`, `cancelled_by`) of a booking.
 * A person has one row per session: a re-book brings the cancelled row back, and the
 * row keeps its last cancel's columns as a trace. So they describe a cancellation
 * only while the status is `cancelled`.
 */
export interface BookingCancelColumns {
  status: string | null;
  late_cancel?: boolean | null;
}

/** The booking is a late cancellation now: cancelled, inside the 4-hour line. The Status column's **Late Cancel** label. */
export function isLateCancellation(row: BookingCancelColumns): boolean {
  return (row.status || "").toLowerCase().trim() === "cancelled" && !!row.late_cancel;
}

/**
 * The booking's last cancel was late, whatever its status now - the trace a re-booked row keeps.
 * For the booking's history only; never a count or the Status column (use `isLateCancellation()`).
 */
export function lastCancelWasLate(row: BookingCancelColumns): boolean {
  return !!row.late_cancel;
}

/**
 * Who cancelled the booking and why, while it is cancelled: the kind of a staff cancel
 * (`cancel_kind`), the reason's text, the extra note and who did it - null for any other status, so a
 * re-booked row's trace never reads as a cancellation. Shown through `cancelledByLine`.
 */
export function bookingCancelTrace(row: {
  status: string | null;
  cancel_kind?: string | null;
  cancel_reason?: string | null;
  cancel_note?: string | null;
  cancelled_by?: string | null;
}): { kind: string | null; reason: string | null; note: string | null; by: string | null } | null {
  if ((row.status || "").toLowerCase().trim() !== "cancelled") return null;
  return { kind: row.cancel_kind ?? null, reason: row.cancel_reason ?? null, note: row.cancel_note ?? null, by: row.cancelled_by ?? null };
}

/** The statuses that close a booking: it was checked in, marked absent or cancelled. */
const SETTLED_BOOKING_STATUSES = new Set(["attended", "checked_in", "no_show", "cancelled"]);

/**
 * A booking on a session that has ended but is still waiting to be processed - neither checked in,
 * marked absent nor cancelled (in practice still `confirmed`). Its session reads "No one attended"
 * until staff process it.
 */
export function isUnsettledBooking(status: string | null | undefined): boolean {
  return !SETTLED_BOOKING_STATUSES.has((status || "confirmed").toLowerCase().trim());
}

/**
 * The chip for a past session's unprocessed bookings: amber, the academy has to act (check
 * them in or mark them absent). The Per Session Report and the Dashboard sessions card share it.
 */
export function notCheckedInMeta(count: number): { label: string; tone: StatusTone } {
  return { label: `${count} not checked in`, tone: "warning" };
}
