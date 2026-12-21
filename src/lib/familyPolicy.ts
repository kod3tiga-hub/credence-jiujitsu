// The family / guardian / consent policy. Pages, hooks and (where possible) DB functions read
// guardian, consent and registration rules from here instead of hardcoding an age or flag.
//
// Age math and the kids-vs-adults *program* cutoff live in agePolicy.ts; this module adds the
// *legal / guardian* policy on top of it.
//
// The legal-minor line is 18, separate from the program cutoff (16). Under 18 a person is
// a child member of a guardian - no own login, guardian-managed, private - while from 16 they
// already train and bill in the adults program (agePolicy.ADULT_MIN_AGE).

import { LEGAL_ADULT_AGE, getAgeFromDob } from "@/lib/agePolicy";

// Age thresholds (all at LEGAL_ADULT_AGE = 18)

/** Under this age a member must have a guardian and gets no independent login. */
export const GUARDIAN_REQUIRED_MAX_AGE = LEGAL_ADULT_AGE;
/** Youngest age at which a person may self-register their own account. */
export const MIN_INDEPENDENT_REGISTRATION_AGE = LEGAL_ADULT_AGE;
/** Age at which a managed child becomes eligible to convert to their own account. */
export const INDEPENDENT_ACCOUNT_AGE = LEGAL_ADULT_AGE;

// Policy defaults

/** Guardian relationships require admin verification before they grant access. */
export const GUARDIAN_VERIFICATION_REQUIRED = true;
/** Child profiles are private (not publicly searchable / visible) by default. */
export const CHILD_PUBLIC_VISIBILITY_DEFAULT = false;

// Consent

/** Distinct consent types - recorded individually so each can be withdrawn alone. */
export const CONSENT_TYPES = [
  "training", // participation in training services
  "photo", // photos / video of the member
  "public_recognition", // public belt promotions, achievements, leaderboards
  "marketing", // marketing communications
] as const;
export type ConsentType = (typeof CONSENT_TYPES)[number];

/**
 * The studio's General Membership Terms and Conditions: accepted once per account at sign-up (and
 * on a guardian's behalf for a child), recorded in consent_records alongside the per-child consents
 * above. `media` is opt-out - it is granted on acceptance and the opt-out is recorded as
 * withdrawn_at.
 */
export const AGREEMENT_CONSENT_TYPES = ["terms", "training_waiver", "media"] as const;
export type AgreementConsentType = (typeof AGREEMENT_CONSENT_TYPES)[number];

/**
 * Version of the Membership T&C + waiver text - the newest `waiver_versions` row, which the
 * database's `current_terms_version` reads. Publishing a new version is a migration that inserts a
 * row; bump this with it.
 */
export const CURRENT_TERMS_VERSION = "2026-10-31";

/** How each child consent is named to the guardian (Family → Add Child, the sign-up's child steps). */
export const CHILD_CONSENT_LABEL: Record<ConsentType, [string, string]> = {
  training: ["Training", "Required. Lets your child join classes."],
  photo: ["Photo", "Class photos may include your child."],
  public_recognition: ["Public recognition", "Name shown for belt promotions and events."],
  marketing: ["Marketing", "Photos may be used on academy social media."],
};

/** The guardian's agreement on a child's behalf - the same words in Add Child and the sign-up. */
export const GUARDIAN_AGREEMENT_TEXT =
  "As parent or guardian, I agree to the Membership Terms and Conditions, the Rules of Membership and the Waiver & Release of Liability on my child’s behalf.";

/** Consent types that must be granted before a member may train. */
export const REQUIRED_CONSENT_TYPES: readonly ConsentType[] = ["training"];

/**
 * Version stamp for the current consent/policy text. Bump when the wording of
 * any consent changes so previously granted consents are recorded against the
 * version that was in effect when they were given.
 */
export const CURRENT_CONSENT_POLICY_VERSION = "2026-06-09";

/**
 * True when a known member is below the guardian-required age. Unknown
 * birthdates resolve to false (adult default), matching agePolicy's handling.
 */
export function requiresGuardian(dateOfBirth: string | null | undefined): boolean {
  const age = getAgeFromDob(dateOfBirth);
  return age !== null && age < GUARDIAN_REQUIRED_MAX_AGE;
}

/**
 * True when a person may create their own account. Unknown birthdates resolve to true (can't block
 * a missing DOB); a known under-age person must register via a guardian instead.
 *
 * Sign-up step 2, Add Member / Import Legacy Members, and - for an API call that skips both -
 * handle_new_user in the database.
 */
export function canRegisterIndependently(dateOfBirth: string | null | undefined): boolean {
  const age = getAgeFromDob(dateOfBirth);
  return age === null || age >= MIN_INDEPENDENT_REGISTRATION_AGE;
}

/**
 * Sign-up: shown on the first screen, under the date of birth, when someone under 18 chose to
 * register themselves (registrationValidation.underAgeBlock).
 */
export const UNDER_18_SIGNUP_MESSAGE =
  "Ask a parent or guardian to sign up and choose “My child”. They’ll add you and manage your bookings.";

/**
 * Add Member / Import Legacy Members: the row's refusal. The edge function's
 * validateRow says the same words.
 */
export const UNDER_18_ADMIN_MESSAGE =
  "Under 18 — add them as a child of their guardian (Members → Add Child Member), not as their own account";

// Who a sign-up is for

/**
 * The first question of the sign-up: "Me", "My child" or "Me and my child". Stored on the
 * account as `user_metadata.signup_for` (registrationFlow.ts writes it). It only steers which
 * questions are asked; it grants nothing.
 */
export const SIGNUP_FOR_VALUES = ["self", "child", "self_and_child"] as const;
export type SignupFor = (typeof SIGNUP_FOR_VALUES)[number];

export function parseSignupFor(value: unknown): SignupFor | null {
  return typeof value === "string" && (SIGNUP_FOR_VALUES as readonly string[]).includes(value)
    ? (value as SignupFor)
    : null;
}

/** The sign-up choice registers at least one child (child steps follow the parent's own). */
export function signupIncludesChild(signupFor: SignupFor | null | undefined): boolean {
  return signupFor === "child" || signupFor === "self_and_child";
}

/**
 * A parent who does not train: chose "My child" AND has added a child. Both are needed -
 * the choice alone is a browser-written flag, so it may only skip the parent's own training
 * questions once a child is actually being registered. "Me and my child" trains, so it is
 * never guardian-only. `childCount` = the children the account manages, pending or verified.
 */
export function isGuardianOnlyAccount({ signupFor, childCount }: { signupFor: SignupFor | null | undefined; childCount: number | null | undefined }): boolean {
  return signupFor === "child" && (childCount ?? 0) > 0;
}

/**
 * True when a managed child is old enough to convert to an independent account
 * Unknown birthdates resolve to false.
 */
export function isEligibleForOwnAccount(dateOfBirth: string | null | undefined): boolean {
  const age = getAgeFromDob(dateOfBirth);
  return age !== null && age >= INDEPENDENT_ACCOUNT_AGE;
}
