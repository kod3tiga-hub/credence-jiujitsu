import { supabase } from "@/integrations/supabase/client";
import { canBook, canBookClass, type MembershipWithPlan } from "@/hooks/useMembership";
import { addDays, formatYmd, parseYmd, todayJakartaYmd } from "@/lib/format";
import { isOffline, offlineMessage } from "@/lib/offline";
import { answerLost } from "@/lib/recoveryHelp";
import { reportActionDone, reportActionFailure } from "@/lib/failureLog";
import { isClassFitMessage } from "@/lib/classEligibility";
import { TRAINING_GATE_MESSAGES } from "@/lib/trainingGate";

/**
 * The member booking path: one validate → book pipeline shared by every member-facing caller
 * (the database writes the history), with Jakarta-aware date math and a duplicate pre-check.
 */

export interface BookableSlot {
  /** class_schedule id */
  id: string;
  /** NULL = an open special class: free for all, no membership needed. */
  class_id: string | null;
  class_name: string;
  class_type: string;
  coach_name: string;
  start_time: string;
  end_time: string;
  /** 0 = unlimited */
  capacity: number;
  booked_count: number;
  training_format?: string | null;
  /** `classes.category`: Open Mat (`open`) is for every age, so a Kids plan is not turned away from it. */
  category?: string | null;
}

// `error?: never` on the success branch is load-bearing, not decoration: this
// project builds with `strictNullChecks: false`, and without it TypeScript cannot
// narrow a boolean-discriminated union at all - every `if (!result.success)
// … result.error` reads as an error. The runtime contract is unchanged: `error`
// only ever exists on the failure branch, so keep accessing it directly (never
// `result.error || "fallback"`).
//
// What each result says is only what is true:
// - success - the booking / cancel is in the database. `recovered`: the answer was lost on the
//  way back, and reading the booking again showed it had gone through.
// - failure - `error` is the sentence to show: a rule's own wording, the offline refusal, or that
//  it didn't go through. Unless `unclear`, nothing changed - the database refused or rolled back,
//  or the read after a lost answer showed nothing. `unclear`: the answer was lost and so was the
//  read that would have told; nothing may be promised either way.
// A failure that is not a rule or offline refusal is recorded in the failure log, once per
// session and person until a try ends booked / cancelled.
export type BookingResult =
  | { success: true; error?: never; unclear?: never; recovered?: boolean }
  | { success: false; error: string; unclear?: boolean };

export const BOOKING_NOT_SENT = "Your booking didn't go through.";
export const BOOKING_UNCLEAR = "We couldn't confirm whether your booking went through.";
export const CANCEL_NOT_SENT = "Your cancellation didn't go through.";
export const CANCEL_UNCLEAR = "We couldn't confirm whether your booking was cancelled.";
export const ALREADY_BOOKED = "You've already booked this class.";
export const NO_LONGER_CANCELLABLE = "This booking can no longer be cancelled.";
/** The database refuses a member's sixth booking of a session they cancelled 5 times. */
export const CANCEL_LIMIT_REACHED = "You have cancelled this session 5 times. Message the academy on WhatsApp if you want to join.";


/**
 * The member rules the database enforces as well (`fn_enforce_member_booking_rules`; migrations
 * `…_one_booking_row` for the 5-cancel limit, `…_signed_waiver_training_gate` for ready to train).
 * Each check below runs first in the browser; the database repeats it so a direct API call cannot
 * skip it. The server only disagrees in a
 * race (the last seat taken between page load and the tap, a membership expiring
 * at midnight) or on clock skew, and then its own wording is shown.
 *
 * One more rule has no fixed sentence: who can join a class. Its message is built from
 * the class's own age range and gender rule ("Girls Class is for girls aged 6–15.", "Toddlers is for
 * ages 4–5.
 */
export const SERVER_BOOKING_RULE_MESSAGES = [
  "You need an active membership to book classes.",
  "Your plan doesn't cover this class.",
  "Your membership is not eligible for this class.",
  // Visit Pass. "Your Visit Pass ends on 2 Dec. …" carries a date, so it is matched by
  // isVisitPassEndsMessage instead of being listed.
  "Your Visit Pass has no visits left.",
  "This class doesn't run on that date.",
  "This class is at full capacity.",
  "This class has already started.",
  "This class is no longer on the schedule.",
  CANCEL_LIMIT_REACHED,
  "Bookings can only be cancelled more than 4 hours before class starts.",
  "Check-in opens when your class starts.",
  "This class has already ended.",
  // Ready to train: the belt grace on a new booking, the waiver / emergency / medical gate
  // on a check-in (trg_training_gate).
  TRAINING_GATE_MESSAGES.belt,
  TRAINING_GATE_MESSAGES.waiver,
  TRAINING_GATE_MESSAGES.emergency,
] as const;

/** "Your Visit Pass ends on 2 Dec. Choose a class on or before that date." (`visit_pass_ends_message()`). */
export const isVisitPassEndsMessage = (message: string): boolean =>
  /^Your Visit Pass ends on \d{1,2} [A-Z][a-z]{2}\. Choose a class on or before that date\.$/.test(message);

/** The server's own message when it refused on one of the shared rules, else null. */
export function serverRuleMessage(error: { code?: string; message?: string } | null): string | null {
  if (!error || error.code !== "23514") return null;
  const message = String(error.message || "");
  return (SERVER_BOOKING_RULE_MESSAGES as readonly string[]).includes(message) || isClassFitMessage(message) || isVisitPassEndsMessage(message)
    ? message
    : null;
}

// Audience helpers (kids vs adults plan mismatch)

export const isKidsAudience = (audience: string | null | undefined): boolean =>
  ["kids", "kid"].includes((audience || "").toLowerCase().trim());

export const isKidsClassType = (classType?: string | null, className?: string | null): boolean =>
  (classType || "").toLowerCase().includes("kids") || (className || "").toLowerCase().includes("kids");

export function hasAudienceMismatch(
  membership: MembershipWithPlan | null,
  slot: Pick<BookableSlot, "class_type" | "class_name"> & Pick<Partial<BookableSlot>, "category">,
): boolean {
  const audience = membership?.plan?.target_audience ?? null;
  if (audience === null) return false;
  // Open Mat is open to every age: the database's plan-audience rule lets any package in.
  if ((slot.category || "").trim().toLowerCase() === "open") return false;
  // The Class Manager category decides when it says so; the type / name guess is the fallback.
  const category = (slot.category || "").trim().toLowerCase();
  const kidsClass = category === "kids" || category === "adults" ? category === "kids" : isKidsClassType(slot.class_type, slot.class_name);
  return isKidsAudience(audience) !== kidsClass;
}

/** A session with no class - an open special class anyone signed in can book. */
export const isOpenSlot = (slot: Pick<BookableSlot, "class_id">): boolean => !slot.class_id;

// Dates (Jakarta-aware, never device-local toISOString)

/**
 * Next occurrence of an ISO weekday (1=Mon … 7=Sun) for booking (WIB).
 * Selecting today's weekday resolves to TODAY (same-day booking is allowed);
 * per-slot the caller/service still blocks classes whose start time has
 * already passed today. Any other weekday resolves to its next occurrence.
 */
export function nextBookingDateForDay(selectedDay: number): string {
  const today = parseYmd(todayJakartaYmd());
  const currentDay = today.getDay() || 7; // JS Sun=0 → ISO 7
  const daysUntilNext = (selectedDay - currentDay + 7) % 7; // 0 = today (same weekday)
  return formatYmd(addDays(today, daysUntilNext));
}

// Booking

export interface BookClassOptions {
  userId: string;
  /** Active member id (family switcher); null/undefined → self, user-keyed */
  memberId?: string | null;
  /** True when a guardian books for a child (bookings.user_id must be NULL) */
  isChildBooking?: boolean;
  membership: MembershipWithPlan | null;
  slot: BookableSlot;
  bookingDate: string;
  /** An active coach books without a membership. */
  isCoach?: boolean;
}

export async function bookClassForMember(opts: BookClassOptions): Promise<BookingResult> {
  const { userId, memberId, isChildBooking, membership, slot, bookingDate, isCoach } = opts;
  // Offline: refused before anything is sent, never queued.
  if (isOffline()) return { success: false, error: offlineMessage("booking") };

  // A coach booking for themselves skips the membership and package gates - the same exception
  // `fn_enforce_member_booking_rules` makes on the server. Booking on behalf of a child is never a
  // coach booking, so the child's own membership still rules. `memberId` is not part of this test:
  // a coach login always has a self-member row, so the active member is always set.
  const coachSelfBooking = !!isCoach && !isChildBooking;
  // A special class with no class is open to every account - the database skips the
  // same three gates for it (`fn_enforce_member_booking_rules`, v_class_id NULL).
  const skipMembershipGates = coachSelfBooking || isOpenSlot(slot);

  // 1. Membership gate
  const membershipCheck = isOpenSlot(slot)
    ? { allowed: true, reason: "" }
    : canBook(membership, { isCoach: coachSelfBooking, sessionDate: bookingDate });
  if (!membershipCheck.allowed) {
    return { success: false, error: membershipCheck.reason };
  }

  // 2. Audience (kids vs adults) gate
  if (!skipMembershipGates && hasAudienceMismatch(membership, slot)) {
    return {
      success: false,
      error: "Your plan doesn't cover this class.",
    };
  }

  // 3. Package class-access gate (DB trigger is the authority; this is UX)
  if (!skipMembershipGates) {
    const accessCheck = canBookClass(membership, slot.class_id);
    if (!accessCheck.allowed) {
      return { success: false, error: accessCheck.reason };
    }
  }

  // 4. Capacity gate (0 = unlimited)
  if (slot.capacity > 0 && slot.booked_count >= slot.capacity) {
    return { success: false, error: "This class is at full capacity." };
  }

  // 4b. Same-day gate: a class that already started today can't be booked.
  if (bookingDate === todayJakartaYmd()) {
    const started = new Date(`${bookingDate}T${slot.start_time}`).getTime() <= Date.now();
    if (started) {
      return { success: false, error: "This class has already started." };
    }
  }

  // 5. Duplicate pre-check (child bookings have user_id NULL, so the
  //   unique constraint can't catch them; check client-side for everyone)
  const scopeCol: "member_id" | "user_id" = memberId ? "member_id" : "user_id";
  const scopeVal = memberId ?? userId;
  // A fresh query each time - the same read answers the pre-check and the check after a lost answer.
  const findBooking = () =>
    supabase
      .from("bookings")
      .select("id")
      .eq(scopeCol, scopeVal)
      .eq("schedule_id", slot.id)
      .eq("booking_date", bookingDate)
      .in("status", ["confirmed", "attended"])
      .limit(1);
  const target = `${slot.id}|${bookingDate}|${scopeVal}`;
  const { data: existing } = await findBooking();
  if (existing && existing.length > 0) {
    // Booked already - after an unclear try, that try had landed.
    reportActionDone("portal.book", target);
    return { success: false, error: ALREADY_BOOKED };
  }

  // 6. Book. member_book_session inserts the booking, or brings their cancelled one for this
  //   session back (one row per person per session), and writes its
  //   `created` history row. The class / coach / time / format snapshots are written by the
  //   database from the schedule (fn_populate_booking_snapshots), so a request cannot rewrite its
  //   history. An account books itself with no member id; a guardian passes the child's.
  const { error } = await supabase.rpc("member_book_session", {
    p_schedule_id: slot.id,
    p_booking_date: bookingDate,
    p_member_id: isChildBooking ? memberId ?? null : null,
  });

  let recovered = false;
  if (error) {
    if (error.code === "23505") {
      reportActionDone("portal.book", target);
      return { success: false, error: ALREADY_BOOKED };
    }
    const ruleMessage = serverRuleMessage(error);
    if (ruleMessage) return { success: false, error: ruleMessage };
    const msg = String(error.message || "");
    if (!answerLost(error)) {
      if (msg.toLowerCase().includes("not eligible")) return { success: false, error: msg };
      reportActionFailure("portal.book", target, error);
      return { success: false, error: BOOKING_NOT_SENT };
    }
    // The answer was lost: the booking may be in all the same (with its history row, written in
    // the same statement).
    const { data: now, error: readError } = await findBooking();
    if (readError || !now?.length) reportActionFailure("portal.book", target, error);
    if (readError) return { success: false, error: BOOKING_UNCLEAR, unclear: true };
    if (!now?.length) return { success: false, error: BOOKING_NOT_SENT };
    recovered = true;
  }

  reportActionDone("portal.book", target);
  return recovered ? { success: true, recovered } : { success: true };
}

// Cancel (one gate + history row for every member cancel path)

/** Members may cancel only more than this many hours before class start. */
export const CANCEL_CUTOFF_HOURS = 4;

/**
 * The house rules the Book page lists under BOOKING INFORMATION. Every line is a rule the system
 * enforces, in the browser and again in the database (fn_enforce_member_booking_rules,
 * guard_booking_user_update). A coach books without a membership, so that line is left out.
 */
export function bookingRulesFor(isCoach: boolean): string[] {
  return [
    ...(isCoach ? [] : ["Booking needs an active membership."]),
    `Cancel bookings up to ${CANCEL_CUTOFF_HOURS} hours before class starts.`,
    "Check-in opens when your class starts and closes when it ends.",
    "A full class cannot be booked.",
  ];
}

export interface CancelBookingOptions {
  bookingId: string;
  /** Class start datetime (booking_date + schedule start_time). */
  classStart: Date;
}

export async function cancelBookingForMember(opts: CancelBookingOptions): Promise<BookingResult> {
  const { bookingId, classStart } = opts;
  if (isOffline()) return { success: false, error: offlineMessage("cancellation") };

  const hoursUntil = (classStart.getTime() - Date.now()) / 3_600_000;
  if (hoursUntil <= CANCEL_CUTOFF_HOURS) {
    return {
      success: false,
      error: `Bookings can only be cancelled more than ${CANCEL_CUTOFF_HOURS} hours before class starts.`,
    };
  }

  // Guarded on status so a double-tap / already-attended row is a no-op.
  const { data, error } = await supabase
    .from("bookings")
    .update({ status: "cancelled" })
    .eq("id", bookingId)
    .eq("status", "confirmed")
    .select("id");

  let recovered = false;
  if (error) {
    const ruleMessage = serverRuleMessage(error);
    if (ruleMessage) return { success: false, error: ruleMessage };
    const failed = () => reportActionFailure("portal.cancel-booking", bookingId, error);
    if (!answerLost(error)) {
      failed();
      return { success: false, error: CANCEL_NOT_SENT };
    }
    // The answer was lost: read the booking to learn whether the cancel landed.
    const { data: now, error: readError } = await supabase.from("bookings").select("status").eq("id", bookingId).maybeSingle();
    if (readError || !now || now.status === "confirmed") failed();
    if (readError || !now) return { success: false, error: CANCEL_UNCLEAR, unclear: true };
    if (now.status === "confirmed") return { success: false, error: CANCEL_NOT_SENT };
    if (now.status !== "cancelled") return { success: false, error: NO_LONGER_CANCELLABLE };
    recovered = true;
  } else if (!data || data.length === 0) {
    // No confirmed row: already cancelled is what was asked - Try again after an unclear cancel
    // that had landed ends here.
    const { data: now } = await supabase.from("bookings").select("status").eq("id", bookingId).maybeSingle();
    if (now?.status !== "cancelled") return { success: false, error: NO_LONGER_CANCELLABLE };
    reportActionDone("portal.cancel-booking", bookingId);
    return { success: true, recovered: true };
  }

  // The `cancelled` history row is written by the database with the cancel (trg_log_member_booking_event).
  reportActionDone("portal.cancel-booking", bookingId);
  return recovered ? { success: true, recovered } : { success: true };
}

// Check-in (window-gated self check-in, writes checked_in_at)

export interface CheckInBookingOptions {
  bookingId: string;
  actorId: string;
  classStart: Date;
  classEnd: Date;
}

export async function checkInBookingForMember(opts: CheckInBookingOptions): Promise<BookingResult> {
  const { bookingId, actorId, classStart, classEnd } = opts;
  if (isOffline()) return { success: false, error: offlineMessage("check-in") };
  const now = Date.now();

  if (now < classStart.getTime()) {
    return { success: false, error: `Check-in opens when your class starts.` };
  }
  if (now > classEnd.getTime()) {
    return { success: false, error: "This class has already ended." };
  }

  const { data, error } = await supabase
    .from("bookings")
    .update({ status: "attended", checked_in_at: new Date().toISOString() })
    .eq("id", bookingId)
    .eq("status", "confirmed")
    .select("id");

  if (error) {
    return { success: false, error: serverRuleMessage(error) ?? "Failed to check in. Please try again." };
  }
  if (!data || data.length === 0) {
    return { success: false, error: "You're no longer able to check in to this class." };
  }

  await supabase.from("booking_events").insert({
    booking_id: bookingId,
    actor_id: actorId,
    event_type: "checked_in",
    from_status: "confirmed",
    to_status: "attended",
    note: "Checked in by member",
  });

  return { success: true };
}
