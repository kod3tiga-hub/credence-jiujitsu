// The comparable form of a phone number - the key of the database's unique index
// `users_phone_unique` (SQL `public.phone_key`), and the same
// rule as `phoneKey` in src/lib/phoneNumber.ts: digits only, a leading "62" and leading
// zeros removed, "" when nothing is left. So "+62 812-…", "62812…" and "0812…" are one
// number.
export function phoneKey(value: string | null | undefined): string {
  let digits = (value ?? "").replace(/\D/g, "");
  if (digits.startsWith("62")) digits = digits.slice(2);
  return digits.replace(/^0+/, "");
}

/** The reason a row is skipped - Member Detail uses the same words. */
export const PHONE_ALREADY_REGISTERED = "Phone number already registered";
