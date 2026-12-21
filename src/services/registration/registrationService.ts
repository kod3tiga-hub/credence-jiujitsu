/**
 * Server reads and writes of the member sign-up (src/pages/Register.tsx). Every step saves as it is
 * left, through the same paths the portal already uses:
 * - the account's own answers → its `users` row (RLS: own row, belt columns never sent, only
 *   `declared_belt`);
 * - medical notes → its self `members` row (`update_member_details`), never `users`;
 * - the agreement → `accept_membership_terms` (terms + waiver + media, current version);
 * - the end → `complete_registration`: files the package request and sends the welcome and the
 *   staff "New Member" alert, once;
 * - a child → `add_child_as_guardian` + `complete_child_registration`, as Family → Add Child.
 */

import { supabase } from "@/integrations/supabase/client";
import { sanitizeText } from "@/lib/sanitize";
import { CURRENT_CONSENT_POLICY_VERSION, CURRENT_TERMS_VERSION } from "@/lib/familyPolicy";
import { isPhoneTakenError, PHONE_TAKEN_MESSAGE } from "@/lib/phoneNumber";
import { answerLost } from "@/lib/recoveryHelp";
import { SIGNATURE_REQUIRED_MESSAGE } from "@/lib/trainingGate";
import { fetchWaiverSignatures } from "@/services/registration/waiverService";

export type SaveResult = { success: true; error?: never } | { success: false; error: string };

// "Confirm", not "save": a lost answer may have landed, and these writes are safe to repeat.
// What is already saved is said by the page (src/lib/registrationRecovery.ts).
const SAVE_FAILED = "We couldn't confirm this page was saved. Check your connection and try again.";

/** The `users` columns the sign-up writes. */
export type OwnAnswers = Partial<{
  full_name: string | null;
  date_of_birth: string | null;
  phone: string | null;
  gender: string | null;
  weight_kg: number | null;
  height_cm: number | null;
  institution: string | null;
  residence_area: string | null;
  experience_level: string | null;
  first_time_bjj: boolean;
  declared_belt: string | null;
  previous_academy: string | null;
  program_interest: string | null;
  referral_source: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
}>;

const FREE_TEXT: (keyof OwnAnswers)[] = ["full_name", "institution", "residence_area", "previous_academy", "referral_source", "emergency_contact_name"];

export async function saveOwnAnswers(userId: string, answers: OwnAnswers): Promise<SaveResult> {
  const payload: Record<string, unknown> = { ...answers };
  for (const key of FREE_TEXT) {
    const v = payload[key];
    if (typeof v === "string") payload[key] = v.trim() ? sanitizeText(v.trim()) : null;
  }
  const { error } = await supabase.from("users").update(payload as never).eq("id", userId);
  if (error) {
    // The phone number belongs to another account (unique) - the step's own field error, not a
    // connection problem.
    if (isPhoneTakenError(error)) return { success: false, error: PHONE_TAKEN_MESSAGE };
    console.error("Sign-up step not saved:", error);
    return { success: false, error: SAVE_FAILED };
  }
  return { success: true };
}

/** A person the waiver covers: the account's own row, or a child it added. */
export interface WaiverMember {
  id: string;
  name: string;
  self: boolean;
}

/** What the sign-up needs to know beyond `users` to resume: medical notes, the waiver, children. */
export interface RegistrationExtras {
  selfMemberId: string | null;
  medicalNotes: string | null;
  /** An old-style tick of the Membership T&C exists at the current version (accounts that signed up before the waiver step). */
  agreed: boolean;
  childCount: number;
  /** The account's own row and every child it added (a rejected guardian link left out). */
  covered: WaiverMember[];
  /** Those of `covered` with no signature at the current waiver version. */
  unsigned: WaiverMember[];
}

export async function fetchRegistrationExtras(userId: string): Promise<RegistrationExtras> {
  const [self, waiver, family] = await Promise.all([
    supabase.from("members").select("id, medical_notes").eq("legacy_user_id", userId).maybeSingle(),
    supabase.rpc("my_training_waiver"),
    supabase.rpc("get_my_family"),
  ]);
  if (self.error) throw self.error;
  if (waiver.error) throw waiver.error;
  if (family.error) throw family.error;
  const rows = Array.isArray(family.data)
    ? (family.data as { id?: string; role?: string; full_name?: string | null; verification_status?: string }[])
    : [];
  const selfMemberId = (self.data as { id: string } | null)?.id ?? null;
  const covered: WaiverMember[] = [];
  if (selfMemberId) covered.push({ id: selfMemberId, name: rows.find((r) => r.role === "self")?.full_name ?? "", self: true });
  for (const r of rows) {
    if (r.role === "child" && r.id && r.verification_status !== "rejected") covered.push({ id: r.id, name: r.full_name ?? "", self: false });
  }
  const signatures = await fetchWaiverSignatures(covered.map((m) => m.id));
  const signed = new Set(signatures.filter((x) => x.waiver_version === CURRENT_TERMS_VERSION).map((x) => x.member_id));
  return {
    selfMemberId,
    medicalNotes: (self.data as { medical_notes: string | null } | null)?.medical_notes ?? null,
    agreed: !!waiver.data,
    childCount: rows.filter((r) => r.role === "child").length,
    covered,
    unsigned: covered.filter((m) => !signed.has(m.id)),
  };
}

export async function saveOwnMedicalNotes(selfMemberId: string, notes: string): Promise<SaveResult> {
  const { error } = await supabase.rpc("update_member_details", {
    p_member_id: selfMemberId,
    p_details: { medical_notes: sanitizeText(notes.trim()) },
  });
  if (error) {
    console.error("Medical notes not saved:", error);
    return { success: false, error: SAVE_FAILED };
  }
  return { success: true };
}

export async function acceptAgreement(): Promise<SaveResult> {
  const { error } = await supabase.rpc("accept_membership_terms");
  if (error) {
    console.error("Agreement not recorded:", error);
    return { success: false, error: SAVE_FAILED };
  }
  return { success: true };
}

export type CompletionResult =
  | { success: true; packageRequest: "filed" | "refused" | "none"; message: string | null; error?: never }
  | { success: false; error: string };

export async function completeRegistration(planId: string | null, program: string | null): Promise<CompletionResult> {
  const { data, error } = await (supabase as any).rpc("complete_registration", {
    p_plan_id: planId || null,
    p_program: program || null,
  });
  if (error) {
    console.error("Registration not completed:", error);
    // the database refuses until the waiver is signed (for the person and each child they added).
    if (error.message === SIGNATURE_REQUIRED_MESSAGE) return { success: false, error: SIGNATURE_REQUIRED_MESSAGE };
    return { success: false, error: "We couldn't confirm your registration was finished. Check your connection and try again." };
  }
  const result = (data ?? {}) as { package_request?: string; message?: string | null };
  const packageRequest = result.package_request === "filed" || result.package_request === "refused" ? result.package_request : "none";
  return { success: true, packageRequest, message: result.message ?? null };
}

export type ChildPackageResult =
  | { success: true; packageRequest: "filed" | "refused"; message: string | null; error?: never }
  | { success: false; error: string };

/**
 * The package chosen for a child on the sign-up's child page, filed as that child's own request
 * (`request_signup_child_package`) after the waiver is signed - the guardian link may still wait
 * for verification. Safe to repeat: the database files the sign-up's request for a child once. A
 * package the database refuses (other age group, no longer sold) is `refused` with its reason, so
 * the sign-up still finishes and the success screen says why; anything else is a failure to try
 * again.
 */
export async function requestSignupChildPackage(memberId: string, planId: string): Promise<ChildPackageResult> {
  const { data, error } = await supabase.rpc("request_signup_child_package", { p_member_id: memberId, p_plan_id: planId });
  if (error) {
    console.error("Child's package request not sent:", error);
    if (error.message === SIGNATURE_REQUIRED_MESSAGE) return { success: false, error: SIGNATURE_REQUIRED_MESSAGE };
    return { success: false, error: "We couldn't confirm the package request was sent. Check your connection and try again." };
  }
  const result = (data ?? {}) as { package_request?: string; message?: string | null };
  return result.package_request === "refused"
    ? { success: true, packageRequest: "refused", message: result.message ?? null }
    : { success: true, packageRequest: "filed", message: null };
}

/** A child, as the guardian registers them (the studio form + consents + the guardian's agreement). */
export interface ChildRegistration {
  fullName: string;
  dateOfBirth: string;
  gender: string;
  consents: string[];
  details: Record<string, string | number | boolean | null>;
}

/**
 * The child this account already holds with this name and date of birth - how a lost answer from
 * add_child_as_guardian is checked. `null` = not there; `undefined` =
 * the family could not be read, so nothing is known.
 */
export async function findAddedChild(fullName: string, dateOfBirth: string): Promise<string | null | undefined> {
  const { data, error } = await supabase.rpc("get_my_family");
  if (error) return undefined;
  const name = sanitizeText(fullName.trim());
  const rows = Array.isArray(data) ? (data as { id?: string; role?: string; full_name?: string; date_of_birth?: string }[]) : [];
  return rows.find((r) => r.role === "child" && r.full_name === name && r.date_of_birth === dateOfBirth)?.id ?? null;
}

/**
 * Adds the child (add_child_as_guardian) and returns its member id. NOT safe to repeat - a second
 * call adds a second child - so the caller keeps the id and a retry continues with
 * saveChildDetails() instead. When the answer is lost (no error code) the child may have been
 * added: the family is re-read, and a matching child is the one just added. `unclear` = the
 * re-read failed too; the caller must check with `findAddedChild()` before adding again.
 */
export async function addChildMember(
  child: Pick<ChildRegistration, "fullName" | "dateOfBirth" | "gender" | "consents">,
): Promise<{ success: true; memberId: string; error?: never } | { success: false; error: "add-failed" | "unclear" }> {
  const { data: memberId, error } = await supabase.rpc("add_child_as_guardian", {
    p_full_name: sanitizeText(child.fullName.trim()),
    p_date_of_birth: child.dateOfBirth,
    p_gender: child.gender || undefined,
    p_consent_types: child.consents,
    p_policy_version: CURRENT_CONSENT_POLICY_VERSION,
  });
  if (!error && memberId) return { success: true, memberId: memberId as string };
  console.error("Child not added:", error);
  if (error && answerLost(error)) {
    const found = await findAddedChild(child.fullName, child.dateOfBirth);
    if (found) return { success: true, memberId: found };
    if (found === undefined) return { success: false, error: "unclear" };
  }
  return { success: false, error: "add-failed" };
}

/** The rest of the child's form and the guardian's agreement - safe to repeat. */
export async function saveChildDetails(
  memberId: string,
  details: ChildRegistration["details"],
  /** The terms tick. The sign-up does not send it: signing the waiver records the consents. */
  acceptTerms = true,
): Promise<SaveResult> {
  // The guardian link is still pending here, so this goes through complete_child_registration.
  const { error } = await supabase.rpc("complete_child_registration", {
    p_member_id: memberId,
    p_details: details as never,
    p_accept_terms: acceptTerms,
  });
  if (error) {
    console.error("Child details not saved:", error);
    return { success: false, error: "details-failed" };
  }
  return { success: true };
}

export type RegisterChildResult =
  | { success: true; memberId: string; error?: never }
  | { success: false; error: "unclear" | "add-failed" | "details-failed" };

/**
 * Creates the child and the pending guardian link when the sign-up leaves the child's class page, so the waiver on the next page can cover them. Never twice: the family is read first and a
 * child with this name and date of birth is reused - leaving the page again, Back and Continue, or a retry
 * after a lost answer finds them (`findAddedChild`). `unclear` = the family could not
 * be read, so nothing was added. The terms tick is not sent: signing the waiver records the
 * consents (`acceptTerms` false).
 */
export async function registerChild(child: { fullName: string; dateOfBirth: string; gender: string; programInterest: string | null }): Promise<RegisterChildResult> {
  const found = await findAddedChild(child.fullName, child.dateOfBirth);
  if (found === undefined) return { success: false, error: "unclear" };
  let memberId = found;
  if (!memberId) {
    const added = await addChildMember({ fullName: child.fullName, dateOfBirth: child.dateOfBirth, gender: child.gender, consents: ["training"] });
    if (!added.success) return { success: false, error: added.error === "unclear" ? "unclear" : "add-failed" };
    memberId = added.memberId;
  }
  const saved = await saveChildDetails(memberId, { program_interest: child.programInterest || null }, false);
  return saved.success ? { success: true, memberId } : { success: false, error: "details-failed" };
}

/** Whether an email already has an account (rate-limited; `null` = unknown, never "free"). */
export async function isEmailRegistered(email: string): Promise<boolean | null> {
  const { data, error } = await supabase.rpc("is_email_registered", { p_email: email.trim() });
  if (error) return null;
  return data === true ? true : data === false ? false : null;
}
