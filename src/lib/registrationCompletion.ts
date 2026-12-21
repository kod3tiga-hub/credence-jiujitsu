/**
 * Every member enters the portal with the whole registration filled in.
 *
 * The account is created at step 2 and every later step saves as it goes, so an account can exist half-registered - closed at step 5, or a Google account Google
 * created before any question was asked. The member portal sends such an account back into the
 * sign-up (`/register`, which resumes at the first unanswered step) until it is finished. A
 * half-registered account has no membership, so it cannot book or check in either way.
 *
 * Two checks, both needed:
 * - the `users` columns the form requires (also covers older accounts with no completion stamp);
 * - for a current sign-up (`user_metadata.signup_flow = 2`), the completion stamp the last step
 *   writes (`registration_completed_at`) - medical notes and the agreement live outside `users`, so
 *   the columns alone cannot say the form was finished.
 */

import { isGuardianOnlyAccount, parseSignupFor } from "@/lib/familyPolicy";

/**
 * The `users` columns the sign-up requires to be finished. Everything else
 * the studio asks is collected later - emergency contact and medical before the first check-in,
 * belt and experience within the grace, the rest optional (`REGISTRATION_FIELD_TIMING` in
 * registrationValidation.ts; keep the two equal). A member who finished the sign-up
 * is therefore never sent back to it for a field that now comes later.
 */
export const REGISTRATION_REQUIRED_FIELDS = [
  "phone",
  "date_of_birth",
  "gender",
  "program_interest",
] as const;

export type RegistrationField = (typeof REGISTRATION_REQUIRED_FIELDS)[number];

/**
 * A parent who does not train (familyPolicy.isGuardianOnlyAccount) skips their own class and package.
 * Identity, gender and contact stay required.
 */
export const GUARDIAN_ONLY_SKIPPED_FIELDS: readonly RegistrationField[] = ["program_interest"];

export type RegistrationProfile = Partial<Record<RegistrationField, string | number | null>>;

/** The current sign-up's marker in `user_metadata`. */
export const SIGNUP_FLOW_VERSION = 2;

/** Where the portal sends an account that has not finished the form: the sign-up resumes. */
export const COMPLETE_REGISTRATION_PATH = "/register";

export function requiredRegistrationFields(guardianOnly = false): RegistrationField[] {
  return REGISTRATION_REQUIRED_FIELDS.filter((key) => !guardianOnly || !GUARDIAN_ONLY_SKIPPED_FIELDS.includes(key));
}

export function missingRegistrationFields(profile: RegistrationProfile | null | undefined, guardianOnly = false): RegistrationField[] {
  return requiredRegistrationFields(guardianOnly).filter((key) => {
    const value = profile?.[key];
    return value === null || value === undefined || String(value).trim() === "";
  });
}

export interface RegistrationAccount {
  profile: RegistrationProfile | null | undefined;
  /** The auth user's `app_metadata` (set by the server only). */
  appMetadata: Record<string, unknown> | null | undefined;
  /** The auth user's `user_metadata` (`signup_for`, `signup_flow`, `registration_completed_at`). */
  userMetadata?: Record<string, unknown> | null;
  /**
   * Children the account manages (pending or verified). Only read for a "My child" sign-up;
   * `null` = not loaded yet, which never locks anyone out.
   */
  childCount?: number | null;
  isAdmin: boolean;
  isModerator: boolean;
  isCoach: boolean;
}

/** The account was registered by staff or is not a member: never sent through the sign-up. */
export function isExemptFromRegistration({ appMetadata, isAdmin, isModerator, isCoach }: Omit<RegistrationAccount, "profile">): boolean {
  if (isAdmin || isModerator || isCoach) return true;
  return appMetadata?.provisioned_by === "admin" || appMetadata?.account_type === "coach";
}

/** A current sign-up (`signup_flow` 2) whose last step has not run yet. */
export function awaitingCompletionStamp(userMetadata: Record<string, unknown> | null | undefined): boolean {
  return Number(userMetadata?.signup_flow) === SIGNUP_FLOW_VERSION && !userMetadata?.registration_completed_at;
}

/**
 * Whether this signed-in account must finish the registration before the member portal.
 * Staff and coaches are not members; an account an admin created (Add Member, the legacy
 * import, Add Coach) was registered at the desk, so the admin owns its record. An unread
 * profile is never a reason to lock someone out.
 */
export function needsRegistrationCompletion(account: RegistrationAccount): boolean {
  if (isExemptFromRegistration(account)) return false;
  if (!account.profile) return false;
  const signupFor = parseSignupFor(account.userMetadata?.signup_for);
  // "My child" with no child added yet: the child steps are still to come.
  if (signupFor === "child" && account.childCount === 0) return true;
  const guardianOnly = isGuardianOnlyAccount({ signupFor, childCount: account.childCount });
  if (missingRegistrationFields(account.profile, guardianOnly).length > 0) return true;
  return awaitingCompletionStamp(account.userMetadata);
}

/** `/register`, returning to the page the member was opening once it is finished. */
export function completeRegistrationPath(returnTo: string | null | undefined): string {
  if (!returnTo || !returnTo.startsWith("/") || returnTo.startsWith("//") || returnTo === "/dashboard") {
    return COMPLETE_REGISTRATION_PATH;
  }
  return `${COMPLETE_REGISTRATION_PATH}?returnTo=${encodeURIComponent(returnTo)}`;
}

/**
 * The package chosen for each child on the sign-up's child page, as the account remembers it
 * (`user_metadata.signup_child_plans`, child member id → plan id). The user can write their own
 * metadata, so this only steers which requests the last page sends - the database checks each one
 * (`request_signup_child_package`). Anything that is not a map of non-empty strings is ignored.
 */
export function rememberedChildPlans(metadata: Record<string, unknown> | null | undefined): Record<string, string> | null {
  const raw = metadata?.signup_child_plans;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, string> = {};
  for (const [memberId, planId] of Object.entries(raw as Record<string, unknown>)) {
    if (memberId && typeof planId === "string" && planId) out[memberId] = planId;
  }
  return Object.keys(out).length > 0 ? out : null;
}
