/**
 * Which classes a package lets a member book - the client mirror of the package guard the
 * database puts on **admin** bookings (`booking_package_excludes_class`, read through
 * `admin_booking_refusal()` by `admin_book_sessions`). The member's own
 * bookings are guarded by `fn_enforce_member_booking_rules` and `canBookClass()`.
 *
 * `membership_plans.class_access` lists the class IDs a package can book; an empty list means no
 * class restriction. A member holding several packages is fine if any one lists the class.
 */

import { isVisitPass } from "@/lib/membershipStatus";

/** A `user_memberships` row with its plan, as the admin pickers select it. */
export interface PackageRow {
  status: string | null;
  /** A package queued after the running one (renewed early) only counts from this date. */
  start_date?: string | null;
  end_date: string | null;
  bookings_remaining: number | null;
  plan: { name?: string | null; plan_type: string | null; price?: number | string | null; class_access?: unknown; target_audience?: string | null } | null;
}

/** Does this one package's class list include the class? No class (an open session) always does. */
export function planListsClass(classAccess: unknown, classId: string | null | undefined): boolean {
  if (!classId) return true;
  if (!Array.isArray(classAccess) || classAccess.length === 0) return true;
  return classAccess.includes(classId);
}

/**
 * Every package the member can book with on `today` (`YYYY-MM-DD`, Jakarta) - the database's
 * "usable" test: active, not past its end date, and a visit pass with visits left. A
 * package that starts after `sessionDate` (a renewal queued behind the running one) does not
 * count for that session.
 */
export function usablePackages<P extends PackageRow>(rows: P[], today: string, sessionDate: string = today): P[] {
  return rows.filter((m) => {
    if (m.status !== "active") return false;
    if (m.start_date && m.start_date.slice(0, 10) > sessionDate) return false;
    if (isVisitPass(m.plan)) {
      return (m.bookings_remaining ?? 0) > 0 && (!m.end_date || m.end_date >= today);
    }
    return !m.end_date || m.end_date >= today;
  });
}

export type PackageRefusal = "no_package" | "not_in_package" | "no_visits" | "pass_ends";

/**
 * Which package pays for a class on `sessionDate`, or why none can - the client mirror of
 * `booking_package_choice`. A running time-based package that lists the class costs no
 * visit; otherwise a visit pass with visits left that lists the class and runs through the session date.
 * `pays` is the row that pays (null for a refusal), `endsOn` the latest end of the passes that ran out of
 * dates (for the `pass_ends` sentence). Staff pickers and the portal ask this; the database decides.
 */
export function packageChoice<P extends PackageRow>(
  rows: P[],
  today: string,
  sessionDate: string,
  classId: string | null | undefined,
): { pays: P | null; refusal: PackageRefusal | null; endsOn: string | null } {
  const running = rows.filter(
    (m) =>
      m.status === "active" &&
      !(m.start_date && m.start_date.slice(0, 10) > sessionDate) &&
      (!m.end_date || m.end_date.slice(0, 10) >= today),
  );
  const timed = running.filter((m) => !isVisitPass(m.plan));
  const passes = running.filter((m) => isVisitPass(m.plan));

  const free = timed.find((m) => planListsClass(m.plan?.class_access, classId));
  if (free) return { pays: free, refusal: null, endsOn: null };

  const opening = passes
    .filter((m) => planListsClass(m.plan?.class_access, classId))
    .sort((a, b) => (a.end_date ?? "9999-12-31").localeCompare(b.end_date ?? "9999-12-31"));
  const withVisits = opening.filter((m) => (m.bookings_remaining ?? 0) > 0);
  const pays = withVisits.find((m) => !m.end_date || sessionDate <= m.end_date.slice(0, 10));
  if (pays) return { pays, refusal: null, endsOn: null };

  if (passes.length === 0) return { pays: null, refusal: timed.length > 0 ? "not_in_package" : "no_package", endsOn: null };
  if (opening.length === 0) return { pays: null, refusal: "not_in_package", endsOn: null };
  if (withVisits.length > 0) {
    const endsOn = withVisits.reduce((latest, m) => (m.end_date && m.end_date > latest ? m.end_date : latest), "").slice(0, 10);
    return { pays: null, refusal: "pass_ends", endsOn };
  }
  return { pays: null, refusal: "no_visits", endsOn: null };
}

/** The `class_access` of every `usablePackages()` row. */
export function usableClassAccess(rows: PackageRow[], today: string, sessionDate: string = today): unknown[] {
  return usablePackages(rows, today, sessionDate).map((m) => m.plan?.class_access);
}

/**
 * Does the member's package allow this class? `accesses` is `usableClassAccess()`. This is the
 * package-list part only: an empty `accesses` returns true, so a member with no usable package
 * is not stopped here. Admin bookings refuse that case (`no_package`) - ask
 * `adminBookingRefusal()` (`src/lib/adminBookingEligibility.ts`), which uses this test.
 */
export function packageAllowsClass(accesses: unknown[], classId: string | null | undefined): boolean {
  if (accesses.length === 0) return true;
  return accesses.some((a) => planListsClass(a, classId));
}
