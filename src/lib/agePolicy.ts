// Single source of truth for age-based program classification.
//
// Age bands (inclusive lower bounds, in whole years):
//  - toddler: 4–5
//  - kids: 6–15
//  - adults: 16+
//
// Membership / package category is binary ("kids" | "adults"): toddlers AND kids
// both bill as the "kids" package - only 16+ is "adults".
//
// This MUST stay in sync with the DB trigger set_user_membership_category_from_age,
// which classifies age < ADULT_MIN_AGE as 'kids'. If you change ADULT_MIN_AGE here,
// also update that trigger and re-backfill user_memberships.category.
//
// The LEGAL line is different (the studio's registration
// form): under LEGAL_ADULT_AGE = 18 a person is a minor - no own login, a guardian
// manages them, hidden from public profiles / rosters / Friends. A 16–17-year-old is
// therefore a minor (child member of a guardian) who still trains and bills as an ADULT
// and wears adult belts. familyPolicy.ts builds the guardian rules on LEGAL_ADULT_AGE;
// keep handle_new_user, the child RPCs, the privacy RPCs and bulk-import-members'
// validateRow.ts at 18.

/** Age (inclusive) at which the toddler band begins. */
export const TODDLER_MIN_AGE = 4;
/** Age (inclusive) at which the kids band begins. */
export const KIDS_MIN_AGE = 6;
/** Age (inclusive) at which a member is in the adults program / package. */
export const ADULT_MIN_AGE = 16;
/** Age (inclusive) at which a person is a legal adult: own account, no guardian. */
export const LEGAL_ADULT_AGE = 18;

export type AgeBand = "toddler" | "kids" | "adults" | "unknown";
/** Binary membership / package audience. Toddlers fold into "kids". */
export type ProgramAudience = "adults" | "kids";

/**
 * Whole years from `dateOfBirth` to today (local time).
 * Returns null when the date is missing, unparseable, or in the future.
 */
export function getAgeFromDob(dateOfBirth: string | null | undefined): number | null {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return null;

  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const hasBirthdayPassed =
    now.getMonth() > dob.getMonth() ||
    (now.getMonth() === dob.getMonth() && now.getDate() >= dob.getDate());
  if (!hasBirthdayPassed) age -= 1;

  return age >= 0 ? age : null;
}

/**
 * Whole years from `dateOfBirth` to the calendar day `onYmd` (`YYYY-MM-DD`) - the age on a
 * booking date, as SQL `date_part('year', age(onYmd, dob))` reads it. Compared as calendar
 * days, so no time zone moves a birthday. Null when either date is missing or unparseable,
 * or the person is not born yet on that day.
 */
export function getAgeOnDate(dateOfBirth: string | null | undefined, onYmd: string): number | null {
  const parts = (s: string | null | undefined) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || "");
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  };
  const dob = parts(dateOfBirth);
  const on = parts(onYmd);
  if (!dob || !on) return null;
  let age = on[0] - dob[0];
  if (on[1] < dob[1] || (on[1] === dob[1] && on[2] < dob[2])) age -= 1;
  return age >= 0 ? age : null;
}

/**
 * Finest age band, or "unknown" when the birthdate is missing/invalid.
 * Any child below the kids cutoff (incl. under 4) classifies as "toddler" -
 * they still train in, and bill as, the kids program.
 */
export function getAgeBand(dateOfBirth: string | null | undefined): AgeBand {
  const age = getAgeFromDob(dateOfBirth);
  if (age === null) return "unknown";
  if (age >= ADULT_MIN_AGE) return "adults";
  if (age >= KIDS_MIN_AGE) return "kids";
  return "toddler";
}

/**
 * Program audience for grouping / filtering: "adults" | "kids" | "unknown".
 * Toddlers fold into "kids".
 */
export function getMemberStage(dateOfBirth: string | null | undefined): ProgramAudience | "unknown" {
  const band = getAgeBand(dateOfBirth);
  if (band === "unknown") return "unknown";
  return band === "adults" ? "adults" : "kids";
}

/**
 * Membership / package audience for forms & pricing, where the value must
 * resolve to a concrete default. Unknown age resolves to "adults".
 */
export function getMemberAudience(dateOfBirth: string | null | undefined): ProgramAudience {
  return getMemberStage(dateOfBirth) === "kids" ? "kids" : "adults";
}

/**
 * True for a known member in the KIDS program (under ADULT_MIN_AGE): kids classes,
 * kids packages, the kids belt set. Unknown birthdates resolve to adult.
 * Not the privacy / guardian line - that is isMinor().
 */
export function isChild(dateOfBirth: string | null | undefined): boolean {
  return getMemberStage(dateOfBirth) === "kids";
}

/**
 * True for a known legal minor (under LEGAL_ADULT_AGE = 18): needs a guardian, gets no
 * own login, and is hidden from public profiles, class rosters and Friends - the DB
 * filters in get_public_profiles / get_class_bookers / fn_block_minor_friendships use
 * the same 18. Unknown birthdates resolve to adult.
 */
export function isMinor(dateOfBirth: string | null | undefined): boolean {
  const age = getAgeFromDob(dateOfBirth);
  return age !== null && age < LEGAL_ADULT_AGE;
}
