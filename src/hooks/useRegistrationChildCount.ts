import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { parseSignupFor } from "@/lib/familyPolicy";

/**
 * How many children an account registered through "My child" manages (pending or verified) -
 * the second half of familyPolicy.isGuardianOnlyAccount. Read only for that sign-up choice;
 * `null` for everyone else, or when it could not be read (registrationCompletion never locks
 * anyone out on an unread value). `undefined` = still loading for a "My child" account: the gate
 * waits, so it never sends a non-training parent back for the fields they were allowed to skip.
 */
export function useRegistrationChildCount(enabled = true): number | null | undefined {
  const { user } = useAuthContext();
  const forChild = parseSignupFor(user?.user_metadata?.signup_for) === "child";
  const q = useQuery({
    queryKey: ["register", "child-count", user?.id],
    enabled: enabled && !!user?.id && forChild,
    staleTime: 60_000,
    queryFn: async (): Promise<number> => {
      const { data, error } = await supabase.rpc("get_my_family");
      if (error) throw error;
      return (Array.isArray(data) ? (data as { role?: string }[]) : []).filter((r) => r.role === "child").length;
    },
  });
  if (!forChild || !enabled) return null;
  if (q.isPending) return undefined;
  return q.data ?? null;
}
