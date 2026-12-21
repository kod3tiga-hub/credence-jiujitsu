import type { User } from "@supabase/supabase-js";

/** An account this old was not made by the Google sign-in that just finished. */
const NEW_ACCOUNT_WINDOW_MS = 10 * 60_000;

/**
 * Whether a session that just came back from Google belongs to an account that existed
 * before it. Supabase links a Google sign-in to the account that already holds the same
 * email (an admin-made member, an email sign-up), so "Continue with Google" on Create
 * Account can open an existing account - which must not be sent through the sign-up form.
 */
export function isExistingAccount(
  user: Pick<User, "created_at" | "identities">,
  now: number = Date.now(),
): boolean {
  if ((user.identities ?? []).some((identity) => identity.provider !== "google")) return true;
  const createdAt = Date.parse(user.created_at);
  return Number.isFinite(createdAt) && now - createdAt > NEW_ACCOUNT_WINDOW_MS;
}
