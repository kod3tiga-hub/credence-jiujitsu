// Which packages and classes fit a person's age.
//
// One rule for every place that offers a package or a class - sign-up, Create Invoice,
// Update Membership Status, Grant Membership and the "Registering for" pickers:
// - a package fits when its target_audience is the person's program audience
//  (agePolicy: under ADULT_MIN_AGE = kids). A package with no audience fits anyone -
//  the database lets it through too (plan_audience_problem, which create_payment_invoice,
//  admin_record_payment and admin_grant_member_membership all call);
// - a class fits by its Class Manager category: `kids` → kids, `open` (Open Mat) → both,
//  anything else → adults.
// An unknown age filters nothing, so an admin is never left without a choice.

import { LEGAL_ADULT_AGE, getAgeFromDob, getMemberStage, type ProgramAudience } from "@/lib/agePolicy";

/** The person's audience, or "unknown" when the birth date is missing. */
export type AudienceFilter = ProgramAudience | "unknown" | null | undefined;

const known = (a: AudienceFilter): a is ProgramAudience => a === "adults" || a === "kids";

/** Same spellings as the SQL (plan_audience_problem: kids / kid / children). */
export const isKidsPlanAudience = (audience: string | null | undefined): boolean =>
  ["kids", "kid", "children"].includes((audience || "").trim().toLowerCase());

export function planFitsAudience(plan: { target_audience?: string | null }, audience: AudienceFilter): boolean {
  if (!known(audience) || !plan.target_audience) return true;
  return isKidsPlanAudience(plan.target_audience) === (audience === "kids");
}

export function plansForAudience<P extends { target_audience?: string | null }>(
  plans: ReadonlyArray<P>,
  audience: AudienceFilter,
): P[] {
  return plans.filter((p) => planFitsAudience(p, audience));
}

export interface AudienceClass {
  id: string;
  name: string;
  category?: string | null;
}

export function classFitsAudience(cls: { category?: string | null }, audience: AudienceFilter): boolean {
  if (!known(audience)) return true;
  const category = (cls.category || "").trim().toLowerCase();
  if (category === "open") return true;
  return (category === "kids") === (audience === "kids");
}

export function classesForAudience<C extends { category?: string | null }>(
  classes: ReadonlyArray<C>,
  audience: AudienceFilter,
): C[] {
  return classes.filter((c) => classFitsAudience(c, audience));
}

/**
 * The classes a package lets the member book, in the Class Manager's order: its
 * class_access, or - when that list is empty (every class) - the classes of its audience.
 */
export function classesInPlan<C extends AudienceClass>(
  plan: { class_access?: unknown; target_audience?: string | null },
  classes: ReadonlyArray<C>,
): C[] {
  const access = Array.isArray(plan.class_access) ? (plan.class_access as unknown[]).map(String) : [];
  if (access.length > 0) return classes.filter((c) => access.includes(c.id));
  const audience: AudienceFilter = plan.target_audience
    ? (isKidsPlanAudience(plan.target_audience) ? "kids" : "adults")
    : "unknown";
  return classesForAudience(classes, audience);
}

/** The audience a birth date puts a person in, with their age for the hint line. */
export function audienceForDob(dateOfBirth: string | null | undefined): { audience: AudienceFilter; age: number | null } {
  return { audience: getMemberStage(dateOfBirth), age: getAgeFromDob(dateOfBirth) };
}

/** "Kids packages only - age 9." / "No date of birth - every package is shown." */
export function audienceHint(audience: AudienceFilter, age: number | null): string {
  if (!known(audience)) return "No date of birth on file — every package is shown. Add it to show only the right ones.";
  const who = audience === "kids" ? "Kids" : "Adults";
  return `${who} packages only${age !== null ? ` — age ${age}` : ""}.`;
}

/**
 * The portal plan list for the account holder: their own age group
 * under "For you", and - for an adult who can be a guardian (18+) - the kids packages under
 * "For your child", so a parent finds them without asking for one for themselves. An unknown age
 * shows everything under "For you" (nothing is hidden from someone the academy has no date for).
 */
export function groupPlansForAccount<P extends { target_audience?: string | null }>(
  plans: ReadonlyArray<P>,
  own: { audience: AudienceFilter; age: number | null },
): { forYou: P[]; forChild: P[] } {
  if (!known(own.audience)) return { forYou: [...plans], forChild: [] };
  const forYou = plansForAudience(plans, own.audience);
  const canBeGuardian = own.audience === "adults" && (own.age === null || own.age >= LEGAL_ADULT_AGE);
  const forChild = canBeGuardian ? plans.filter((p) => !!p.target_audience && isKidsPlanAudience(p.target_audience)) : [];
  return { forYou, forChild };
}

export interface FamilyChoice {
  id: string;
  dateOfBirth: string | null;
  /** The guardian link's status; a rejected link cannot be asked for. */
  status: string | null;
}

/**
 * The children a parent may ask for a given package for: the ones whose age fits it (an unknown
 * birth date fits, as everywhere) and whose guardian link is not rejected. Pending children stay -
 * the academy verifies the parent before it creates the invoice.
 */
export function childrenForPlan<C extends FamilyChoice>(
  plan: { target_audience?: string | null },
  children: ReadonlyArray<C>,
): C[] {
  return children.filter(
    (c) => c.status !== "rejected" && planFitsAudience(plan, getMemberStage(c.dateOfBirth)),
  );
}
