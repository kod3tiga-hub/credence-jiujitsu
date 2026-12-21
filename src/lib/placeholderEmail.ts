/**
 * The bulk importer gives a legacy member with no email a placeholder address on this
 * domain (`legacy.<name>@legacy.credence.local`). It is a record, not a mailbox: no reset
 * link can reach it, so only an admin can issue that account a password
 * (Member Detail → Reset password).
 */
export const PLACEHOLDER_EMAIL_DOMAIN = "@legacy.credence.local";

export const isPlaceholderEmail = (email: string | null | undefined): boolean =>
  (email ?? "").trim().toLowerCase().endsWith(PLACEHOLDER_EMAIL_DOMAIN);
