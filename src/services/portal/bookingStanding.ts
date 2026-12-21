/**
 * A session's standing for whoever is booking (Book page). A guardian acting as themselves books
 * for themselves *and* their children - each person gets their own booking, checked against their
 * own membership - while a selected child books only for that child. The rules are the ones
 * `memberBookingService` and the database enforce; this only decides what the row and the booking
 * panel say.
 */

import { canBook, canBookClass, type MembershipWithPlan } from "@/hooks/useMembership";
import { classJoinLabel, combinedJoinRule, sessionFitCheck, type ClassFit } from "@/lib/classEligibility";
import { isVisitPass, membershipOn, visitPassEndsMessage } from "@/lib/membershipStatus";
import { packageChoice } from "@/lib/classAccess";
import { bookingUsesLine, heldOf } from "@/lib/visitPassMember";
import { hasAudienceMismatch } from "@/services/bookings/memberBookingService";
import { dayMonthYear, toMinutes } from "@/lib/portalFormat";
import type { TimetableSession } from "@/hooks/usePortalWeekSessions";

export interface FamilyMember {
  /** members.id */
  id: string;
  name: string;
  first: string;
  isSelf: boolean;
  isKid: boolean;
  /** Who can join a class is decided by age on the class date and gender. */
  dateOfBirth?: string | null;
  gender?: string | null;
  photo: string | null;
  belt: string | null;
  stripes: number;
  /** The package that describes them today (running, else the latest not queued). */
  membership: MembershipWithPlan | null;
  /** Every package row, including a queued renewal - a session is checked against the one covering its date. */
  memberships: MembershipWithPlan[];
}

/**
 * The package a booking on `date` uses: a queued renewal (possibly another package) for a
 * session after the running one ends. Falls back to `membership` when none covers the date,
 * so an expired or pending member still gets their usual reason.
 */
export function membershipForSession(member: Pick<FamilyMember, "membership" | "memberships">, date: string, today?: string): MembershipWithPlan | null {
  return membershipOn(member.memberships ?? [], date, today) ?? member.membership;
}

export interface Attendee {
  member: FamilyMember;
  booked: boolean;
  bookingId: string | null;
  can: boolean;
  /** Line under the name: "Already booked", why they can't, or which plan it uses. */
  reason: string;
  /** What locks them out, when something does: a missing birth date or gender, or their membership. */
  lock?: MembershipLock | null;
  /** The package this booking would use: "Uses 1 visit from Open Mat Pass" / "Included in your monthly package". */
  uses: string | null;
}

export type StandingState = "bookable" | "booked" | "full" | "started" | "cancelled" | "locked";

export interface SessionStanding {
  state: StandingState;
  attendees: Attendee[];
  open: Attendee[];
  booked: Attendee[];
  lockLabel: string;
  lockReason: string;
  /** Guardian + kids class: "Booked for Dimas" / "You can book for Dimas". */
  famNote: string;
  bookedLabel: string;
  btnLabel: string;
  started: boolean;
  full: boolean;
}

export interface MembershipLock {
  lock: string;
  reason: string;
}

/** Why a member's membership can't book this session (null = it can). */
export function membershipLock(m: MembershipWithPlan | null, session: Pick<TimetableSession, "isOpen" | "classId" | "classType" | "className"> & Partial<Pick<TimetableSession, "category" | "date">>): MembershipLock | null {
  if (session.isOpen) return null;
  if (m?.status === "pending") return { lock: "Waiting for Verification", reason: "You can book once the academy verifies your payment" };
  const check = canBook(m, { sessionDate: session.date });
  if (!check.allowed) {
    if (/free trial has expired/i.test(check.reason)) return { lock: "Trial ended", reason: "Your free trial has ended" };
    if (/no visits left/i.test(check.reason)) return { lock: "Pass used up", reason: "Your Visit Pass has no visits left" };
    if (/Visit Pass ends/i.test(check.reason)) return { lock: "Pass ends first", reason: check.reason };
    if (/expired/i.test(check.reason)) return { lock: "Membership required", reason: "Your membership has expired" };
    return { lock: "Membership required", reason: "You need an active membership to book this class" };
  }
  if (hasAudienceMismatch(m, { class_type: session.classType, class_name: session.className, category: session.category })) {
    return { lock: "Not your plan", reason: "Your plan doesn't cover this class" };
  }
  // A package that lists its classes (Beginner 1 Month → Beginner Class only) reads the same
  // "Not your plan" as an age-group mismatch: the member's plan doesn't cover this session.
  if (!canBookClass(m, session.classId).allowed) return { lock: "Not your plan", reason: "Your plan doesn't include this class" };
  return null;
}

/**
 * Which package pays for a session and why none can, over everything the person holds:
 * the browser's copy of `booking_package_choice` (`packageChoice`), for the friendly message only - the
 * database decides. `undefined` = nothing running to judge (let `membershipLock` give its usual reason).
 */
export function packageStanding(
  member: Pick<FamilyMember, "memberships">,
  session: Pick<TimetableSession, "isOpen" | "classId" | "date"> & Partial<Pick<TimetableSession, "classType" | "className" | "category">>,
  today: string,
): { pays: MembershipWithPlan | null; lock: MembershipLock | null } | undefined {
  if (session.isOpen) return undefined;
  // A time-based package that has ended by the session date does not cover it (a queued renewal may).
  const rows = (member.memberships ?? []).filter((m) => isVisitPass(m.plan) || !m.end_date || m.end_date.slice(0, 10) >= session.date);
  // Without a Visit Pass the usual per-date check (`membershipForSession`) judges.
  if (!rows.some((m) => isVisitPass(m.plan))) return undefined;
  const choice = packageChoice(rows, today, session.date, session.classId);
  if (choice.pays) {
    const audience = { class_type: session.classType, class_name: session.className, category: session.category };
    if (hasAudienceMismatch(choice.pays, audience)) {
      return { pays: null, lock: { lock: "Not your plan", reason: "Your plan doesn't cover this class" } };
    }
    return { pays: choice.pays, lock: null };
  }
  switch (choice.refusal) {
    case "pass_ends":
      return { pays: null, lock: { lock: "Pass ends first", reason: visitPassEndsMessage(choice.endsOn!) } };
    case "no_visits":
      return { pays: null, lock: { lock: "Pass used up", reason: "Your Visit Pass has no visits left" } };
    case "not_in_package":
      return { pays: null, lock: { lock: "Not your plan", reason: "Your plan doesn't include this class" } };
    default:
      return undefined;
  }
}

/** "Your membership" / "Uses Kids · 1 Month, active until 17 Oct 2026". */
export function membershipLine(member: FamilyMember): string {
  if (member.isSelf) return "Your membership";
  const m = member.membership;
  if (!m?.plan?.name) return "No membership";
  return m.end_date ? `Uses ${m.plan.name}, active until ${dayMonthYear(m.end_date)}` : `Uses ${m.plan.name}`;
}

const joinNames = (names: string[]) =>
  names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;

export function sessionStanding(
  session: TimetableSession,
  acting: FamilyMember[],
  /** `${memberId}|${scheduleId}|${date}` → booking id, for confirmed or attended bookings. */
  bookedIndex: Map<string, string>,
  today: string,
  nowMinutes: number,
): SessionStanding {
  const started = session.date < today || (session.date === today && toMinutes(session.start) <= nowMinutes);
  const full = session.capacity > 0 && session.booked >= session.capacity;
  const guardian = acting.some((m) => m.isSelf) && acting.some((m) => m.isKid);

  // Who can join is the class's own age range and gender rule, read on the class date (the same
  // sentence the database refuses with). A person it rules out is not listed; one who only lacks a
  // birth date or a gender stays, locked with "Add … first.".
  const fits = new Map<string, ClassFit | null>(
    acting.map((m) => [
      m.id,
      session.isOpen && !session.specialRule
        ? null
        : sessionFitCheck([session.joinRule, session.specialRule], { dateOfBirth: m.dateOfBirth, gender: m.gender, isChild: m.isKid, firstName: m.first }, session.date),
    ]),
  );
  // Someone already booked stays listed even if the class's limits changed since.
  const eligible = acting.filter((m) => !fits.get(m.id) || fits.get(m.id)!.needsDetail || bookedIndex.has(`${m.id}|${session.key}`));
  const standingOf = (m: FamilyMember) => packageStanding(m, session, today);
  const lockOf = (m: FamilyMember): MembershipLock | null => {
    const fit = fits.get(m.id);
    if (fit?.needsDetail) return { lock: "Add details", reason: fit.hint ?? fit.message };
    const byPackage = standingOf(m);
    if (byPackage) return byPackage.lock;
    return membershipLock(membershipForSession(m, session.date, today), session);
  };
  const attendees: Attendee[] = eligible.map((member) => {
    const bookingId = bookedIndex.get(`${member.id}|${session.key}`) ?? null;
    const lock = lockOf(member);
    const booked = !!bookingId;
    const can = !booked && !lock && !started && !full && !session.cancelled;
    const pays = can ? standingOf(member)?.pays ?? null : null;
    const uses = pays ? bookingUsesLine(heldOf(pays)) : null;
    return { member, booked, bookingId, can, lock, uses, reason: booked ? "Already booked" : lock ? lock.reason : uses ?? membershipLine(member) };
  });
  const open = attendees.filter((a) => a.can);
  const booked = attendees.filter((a) => a.booked);

  let state: StandingState;
  let lockLabel = "";
  let lockReason = "";
  if (session.cancelled) {
    state = "cancelled";
    lockLabel = "Cancelled";
  } else if (booked.length && !open.length) {
    state = "booked";
  } else if (started) {
    state = "started";
    lockLabel = "Class started";
  } else if (!attendees.length) {
    state = "locked";
    lockLabel = classJoinLabel(combinedJoinRule(session.joinRule, session.specialRule)) ?? "Not open to you";
    // One person looking: say why, in the class's own words ("Toddlers is for ages 4–5. Rafi is 7.").
    lockReason = acting.length === 1 ? fits.get(acting[0].id)?.message ?? "" : "";
  } else if (full && !booked.length) {
    state = "full";
    lockLabel = "Class full";
  } else if (open.length) {
    state = "bookable";
  } else {
    state = "locked";
    const lock = attendees[0].lock ?? null;
    lockLabel = lock?.lock ?? "Class full";
    lockReason = lock?.reason ?? "";
  }

  const kidAttendees = attendees.filter((a) => a.member.isKid);
  const famNote = guardian && session.isKids && kidAttendees.length
    ? kidAttendees.some((a) => a.booked)
      ? `Booked for ${joinNames(kidAttendees.filter((a) => a.booked).map((a) => a.member.first))}`
      : kidAttendees.some((a) => a.can)
        ? `You can book for ${joinNames(kidAttendees.filter((a) => a.can).map((a) => a.member.first))}`
        : ""
    : "";

  const bookedSelf = booked.some((a) => a.member.isSelf);
  const bookedKids = booked.filter((a) => !a.member.isSelf).map((a) => a.member.first);
  const bookedLabel = bookedSelf && bookedKids.length
    ? `You & ${joinNames(bookedKids)}`
    : !bookedSelf && bookedKids.length && guardian
      ? `${joinNames(bookedKids)} booked`
      : "Booked";

  const btnLabel = guardian && open.length && open.every((a) => !a.member.isSelf)
    ? `Book for ${joinNames(open.map((a) => a.member.first))}`
    : "Book Class";

  return { state, attendees, open, booked, lockLabel, lockReason, famNote, bookedLabel, btnLabel, started, full };
}

/** The booking button when several people are picked: "Book for You & Dimas". */
export function bookForLabel(selected: FamilyMember[], guardian: boolean): string {
  if (!selected.length) return "Choose who’s attending";
  if (!guardian || (selected.length === 1 && selected[0].isSelf)) return "Book Class";
  return `Book for ${joinNames(selected.map((m) => (m.isSelf ? "You" : m.first)))}`;
}
