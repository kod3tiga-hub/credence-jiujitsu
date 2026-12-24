import { localPhoneDigits, PHONE_COUNTRY_CODE, phoneKey } from "@/lib/phoneNumber";

/**
 * "I'm the emergency contact" on a child's form (Add Child, the child's Personal info): the
 * guardian's own name and number copied into the child's emergency contact. A copy, not a link -
 * the child's row keeps plain text, so a later change to the guardian's phone does not follow.
 */

export interface GuardianDetails {
  full_name: string | null;
  phone: string | null;
}

export const GUARDIAN_CONTACT_MISSING_PHONE = "Add your phone number in Profile → Personal Information to use your details here.";

/** The guardian has a name and a number to copy. */
export function canUseGuardianContact(guardian: GuardianDetails | null | undefined): boolean {
  return !!guardian?.full_name?.trim() && !!phoneKey(guardian.phone);
}

/** The saved contact is the guardian: same name (case and spacing ignored), same number (digits only). */
export function isGuardianContact(name: string, phone: string, guardian: GuardianDetails | null | undefined): boolean {
  if (!canUseGuardianContact(guardian)) return false;
  const norm = (s: string | null) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return norm(name) === norm(guardian!.full_name) && phoneKey(phone) === phoneKey(guardian!.phone);
}

/** "+62 81234567890" - the number as the checkbox shows it. */
export function guardianPhoneLabel(phone: string | null): string {
  const digits = localPhoneDigits(phone);
  return digits ? `${PHONE_COUNTRY_CODE} ${digits}` : "";
}
