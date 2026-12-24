/**
 * May staff book this person into this session on this date? The client mirror of the database's
 * `admin_booking_refusal`, which `admin_book_sessions` (the Book
 * Members dialog) asks for each person and date. The SQL function is internal (not callable from
 * the browser), so every admin booking picker answers the same question here and the two must stay
 * equal:
 *
 *   guardian_not_verified  a child member (no own login - `members.account_id IS NULL`) with no
 *                          Verified guardian link
 *   no_package             no running package on that date; an active coach is exempt
 *   not_in_package         no running package lists the class. With the birth date unknown, the
 *                          package's `target_audience` stands in for the age.
 *   no_visits              a Visit Pass lists the class, but every one is out of visits
 *   pass_ends              Visit Passes with visits left end before that date
 *   class_not_for_them     the class's own "Who can join" settings: its age range on the booking
 *                          date and its gender rule - `classFitProblem`, the mirror of
 *                          `booking_class_fit_problem`. Open Mat is for every age unless Class
 *                          Manager says otherwise.
 *
 * Who a class is for comes from `classes.min_age` / `max_age` / `gender_rule`, never the class
 * name, `class_type` or the category. A slot with no class (an open session) is checked for the
 * guardian only. Null = bookable.
 */
import { getAgeOnDate } from "@/lib/agePolicy";
import { packageChoice, type PackageRow } from "@/lib/classAccess";
import { classFitProblem, type ClassJoinRule } from "@/lib/classEligibility";
import { todayJakartaYmd } from "@/lib/format";
import { isKidsPlanAudience } from "@/lib/packageAudience";

export type AdminBookingRefusal =
  | "guardian_not_verified"
  | "no_package"
  | "not_in_package"
  | "no_visits"
  | "pass_ends"
  | "class_not_for_them";

/** What a picker shows in place of the Book button. The longer reason (a tooltip) is
 *  `SERVER_ADMIN_BOOKING_MESSAGES` in `bookingService.ts`; for `class_not_for_them` the picker shows the
 *  class's own sentence ("Girls Class is for girls aged 6–15.") through `classFitProblem()`. */
export const ADMIN_BOOKING_REFUSAL_LABEL: Record<AdminBookingRefusal, string> = {
  guardian_not_verified: "Guardian not verified",
  no_package: "No package",
  not_in_package: "Not in package",
  no_visits: "No visits left",
  pass_ends: "Pass ends first",
  class_not_for_them: "Class doesn't fit",
};

export interface AdminBookingMember {
  /** A child member: a `members` row with no own login (`account_id` null). */
  isChild: boolean;
  /** `users.date_of_birth`, else `members.date_of_birth` - the database reads them in that order. */
  dateOfBirth: string | null | undefined;
  /** An active coach trains without a package; the class rule still holds. */
  isActiveCoach?: boolean;
  /** `users.gender`, else `members.gender` - `male` / `female`, or null when none is recorded. */
  gender?: string | null;
  /** A child's first name for the sentence "Rafi is 7."; an account reads "You are 7.". */
  firstName?: string | null;
}

export interface AdminBookingInput {
  member: AdminBookingMember;
  /** The person's `user_memberships` rows with their plan (`class_access`, `target_audience`). */
  packages: PackageRow[];
  /** The child's `guardian_relationships` rows; ignored for an account. */
  links?: ReadonlyArray<{ verification_status: string | null }>;
  /** `classes.category` of the slot's class - only the package-audience stand-in for an unknown birth date reads it. */
  classCategory: string | null | undefined;
  /** The slot's class settings (`classes.min_age`, `max_age`, `gender_rule`); null for an open session. */
  classRule?: ClassJoinRule | null;
  /** That date's special class age group as a rule (`specialAgeRule`); null = none. Checked even on an open session. */
  specialRule?: ClassJoinRule | null;
  /** The slot's class; null for an open session. */
  classId: string | null | undefined;
  /** The session date, `YYYY-MM-DD`. */
  bookingDate: string;
  /** Jakarta today, `YYYY-MM-DD` (defaults to now) - when an end date runs out. */
  today?: string;
}

/** `true` for a kids class, `false` for adults / Open Mat, `null` when the category says neither. */
export function isKidsCategory(category: string | null | undefined): boolean | null {
  const c = (category || "").trim().toLowerCase();
  if (c === "kids") return true;
  if (c === "adults" || c === "open") return false;
  return null;
}

export function adminBookingRefusal({
  member,
  packages,
  links = [],
  classCategory,
  classRule = null,
  specialRule = null,
  classId,
  bookingDate,
  today = todayJakartaYmd(),
}: AdminBookingInput): AdminBookingRefusal | null {
  // 1. A child member needs a verified guardian before anything else.
  if (member.isChild && !links.some((l) => l.verification_status === "verified")) {
    return "guardian_not_verified";
  }

  // A special class's own age group, open session or not.
  if (
    specialRule &&
    classFitProblem(
      specialRule,
      { dateOfBirth: member.dateOfBirth, gender: member.gender, isChild: member.isChild, firstName: member.firstName },
      bookingDate,
    ) !== null
  ) {
    return "class_not_for_them";
  }

  // An open session (no class) has no package or class rule.
  if (!classId) return null;

  // 2. Who can join: the class's own age and gender settings, never the class name.
  const kidsClass = isKidsCategory(classCategory);
  const age = getAgeOnDate(member.dateOfBirth, bookingDate);
  const misfit =
    classFitProblem(
      classRule,
      { dateOfBirth: member.dateOfBirth, gender: member.gender, isChild: member.isChild, firstName: member.firstName },
      bookingDate,
    ) !== null;

  // 3. An active coach trains without a package; the class rule still holds.
  if (member.isActiveCoach) return misfit ? "class_not_for_them" : null;

  // 4. The package: the one that pays, as booking_package_choice decides.
  const choice = packageChoice(packages, today, bookingDate, classId);
  if (choice.refusal) return choice.refusal;
  // birth date unknown: the package's audience stands in for the age
  const paying = choice.pays;
  if (
    paying &&
    age === null &&
    kidsClass !== null &&
    paying.plan?.target_audience &&
    isKidsPlanAudience(paying.plan.target_audience) !== kidsClass
  ) {
    return "not_in_package";
  }
  return misfit ? "class_not_for_them" : null;
}
