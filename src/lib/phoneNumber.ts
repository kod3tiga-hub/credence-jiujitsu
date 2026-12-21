// Phone fields show a fixed "+62" and take only the number after it, so nobody has to guess between 0812…, 62812… and +62812…. The value saved
// is always "+62" + digits; older rows (0812…, 62812…, "+62 812-…") still display right.
// Used by PhoneNumberInput (admin) and PortalPhoneInput (member/coach portal).

export const PHONE_COUNTRY_CODE = "+62";

/** A stored number → the digits shown after "+62" (country code and leading 0 removed). */
export function localPhoneDigits(value: string | null | undefined): string {
  let digits = (value ?? "").replace(/\D/g, "");
  if (digits.startsWith("62")) digits = digits.slice(2);
  return digits.replace(/^0+/, "");
}

/**
 * What was typed or pasted after "+62" → the value to save ("" when empty). A pasted full
 * number keeps one country code: "+62 812…", "62812…" (11+ digits - a local number after
 * +62 is 9–12 digits starting with 8, or a shorter landline) and "0812…" all give "+62812…".
 */
export function phoneFromLocalInput(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (raw.trim().startsWith("+") || (digits.startsWith("62") && digits.length >= 11)) {
    digits = digits.replace(/^62/, "");
  }
  digits = digits.replace(/^0+/, "");
  return digits ? `${PHONE_COUNTRY_CODE}${digits}` : "";
}

/** The example shown under a phone field the sign-up does not accept. */
export const MOBILE_EXAMPLE = "0812 3456 7890";

/**
 * Sign-up only (a browser check; the server does not repeat it): an Indonesian mobile
 * number - 08 followed by 8–11 digits, i.e. 9–12 digits after +62 starting with 8. Any
 * stored form reads the same way (0812…, 62812…, +62 812-…).
 */
export function isPlausibleMobileNumber(value: string | null | undefined): boolean {
  return /^8\d{8,11}$/.test(localPhoneDigits(value));
}

/**
 * An account's phone number is unique: the database refuses a second account with the same
 * `phoneKey`. Only `users.phone` - an emergency contact number may be shared.
 */
export const PHONE_UNIQUE_INDEX = "users_phone_unique";

/**
 * The comparable form of a number - the digits after +62, leading zeros removed; `null`
 * when there are none. Mirrors SQL `public.phone_key()`, the unique index's key, so
 * 0812…, 62812… and "+62 812-…" are one number.
 */
export function phoneKey(value: string | null | undefined): string | null {
  return localPhoneDigits(value) || null;
}

/** To the person saving their own number (sign-up, Profile, Coach Profile, waiver). */
export const PHONE_TAKEN_MESSAGE =
  "This phone number is already used by another account. Use your own number, or message the academy if it is yours.";

/** To staff - the same words Import Legacy Members uses for a duplicate row. */
export const PHONE_TAKEN_ADMIN_MESSAGE = "Phone number already registered";

/** True when a save was refused because another account already has this phone number. */
export function isPhoneTakenError(error: { code?: string | null; message?: string | null; details?: string | null } | null | undefined): boolean {
  if (!error || error.code !== "23505") return false;
  return `${error.message ?? ""} ${error.details ?? ""}`.includes(PHONE_UNIQUE_INDEX);
}
