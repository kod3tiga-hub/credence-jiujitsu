import { createClient } from "@supabase/supabase-js";

/**
 * A throwaway Supabase client for Create Account. It keeps its session in memory only, never
 * refreshes it, and never shares the app's storage, so a sign-in on it cannot open an account in
 * this browser. `useAuth.isUnconfirmedOwnAccount` uses it to learn whether an email that already
 * has an account is the person's own unconfirmed sign-up, without signing anyone in.
 */
export function createSignupProbeClient() {
  return createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: "credence-signup-probe",
    },
  });
}
