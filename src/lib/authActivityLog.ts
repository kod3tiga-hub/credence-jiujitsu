import { supabase } from "@/integrations/supabase/client";

/**
 * Sign-ins and sign-outs for Admin → Activity Log → Staff. The browser does not insert the row:
 * `log_auth_event` writes it for `auth.uid` with the fixed message
 * for the method, so nobody can write an entry about someone else or with text of their own. It is
 * called while the session exists: right after signing in, right before signing out.
 * Logging never blocks or fails a sign-in or sign-out.
 */

export type AuthLogMethod = "password" | "google" | "session_timeout" | "manual" | "inactivity";

/** Set before the Google redirect, so the sign-in can be logged once the user comes back. */
export const PENDING_GOOGLE_LOGIN_KEY = "credence-pending-google-login";

export async function logAuthEvent(action: "login" | "logout", userId: string | null | undefined, method: AuthLogMethod): Promise<void> {
  if (!userId) return;
  try {
    await supabase.rpc("log_auth_event", { p_action: action, p_method: method });
  } catch {
    // An unlogged sign-in is better than a blocked one.
  }
}
