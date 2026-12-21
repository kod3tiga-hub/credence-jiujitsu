import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseSignupWelcome, SIGNUP_WELCOME_KEY, type SignupWelcome } from "@/lib/signupWelcome";

export const SIGNUP_WELCOME_QUERY_KEY = ["signup-welcome"] as const;

/**
 * The head coach's welcome (Site Settings → Sign-Up Welcome). Its own key, never persisted
 * (unlike `["site-settings"]`, which is kept for 24 h), so an admin's edit shows on the next visit.
 */
export async function fetchSignupWelcome(): Promise<SignupWelcome> {
  const { data, error } = await supabase
    .from("site_settings")
    .select("setting_value")
    .eq("setting_key", SIGNUP_WELCOME_KEY)
    .maybeSingle();
  if (error) throw error;
  return parseSignupWelcome(data?.setting_value ?? null);
}

export function useSignupWelcome() {
  return useQuery({ queryKey: SIGNUP_WELCOME_QUERY_KEY, staleTime: 60_000, queryFn: fetchSignupWelcome });
}
