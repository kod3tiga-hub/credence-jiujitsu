import { z } from "zod";

/**
 * Account password policy - the single source for every form that sets a password
 * (signup, member Profile → Change Password, admin Settings → Change Password).
 *
 * The symbol set mirrors the one Supabase Auth counts for its "lowercase, uppercase
 * letters, digits and symbols" requirement, so a password accepted here is never
 * rejected by the server once that project setting is enabled.
 */
export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt ignores everything past 72 bytes. */
export const PASSWORD_MAX_LENGTH = 72;
export const PASSWORD_SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";

export interface PasswordRule {
  id: "length" | "lowercase" | "uppercase" | "number" | "symbol";
  label: string;
  test: (value: string) => boolean;
}

export const PASSWORD_RULES: readonly PasswordRule[] = [
  { id: "length", label: `At least ${PASSWORD_MIN_LENGTH} characters`, test: (v) => v.length >= PASSWORD_MIN_LENGTH },
  { id: "lowercase", label: "One lowercase letter", test: (v) => /[a-z]/.test(v) },
  { id: "uppercase", label: "One uppercase letter", test: (v) => /[A-Z]/.test(v) },
  { id: "number", label: "One number", test: (v) => /[0-9]/.test(v) },
  { id: "symbol", label: "One symbol (e.g. ! @ # $)", test: (v) => [...v].some((c) => PASSWORD_SYMBOLS.includes(c)) },
];

export const PASSWORD_REQUIREMENT_MESSAGE =
  "Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number, and a symbol";

export const isStrongPassword = (value: string): boolean => PASSWORD_RULES.every((rule) => rule.test(value));

export const strongPasswordSchema = z
  .string()
  .max(PASSWORD_MAX_LENGTH, "Password is too long")
  .refine(isStrongPassword, PASSWORD_REQUIREMENT_MESSAGE);
