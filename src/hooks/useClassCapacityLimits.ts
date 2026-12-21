import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { CLASS_CAPACITY_LIMITS_KEY, parseCapacityLimits } from "@/lib/classCapacity";

/**
 * Not in PERSISTED_PUBLIC_KEYS on purpose: the switch changes whether a class can be
 * booked, so a browser must not keep yesterday's answer for a day.
 */
export const CLASS_CAPACITY_LIMITS_QUERY_KEY = ["class-capacity-limits"] as const;

/**
 * Whether class capacity limits are on (Admin → Class List). Reads as `true`
 * until the setting arrives or when it cannot be read - the database refuses an
 * over-capacity booking anyway, so the page errs on the side of the limit.
 */
export function useClassCapacityLimits(): boolean {
  const { data } = useQuery({
    queryKey: CLASS_CAPACITY_LIMITS_QUERY_KEY,
    queryFn: async (): Promise<boolean> => {
      const { data: row, error } = await supabase
        .from("site_settings")
        .select("setting_value")
        .eq("setting_key", CLASS_CAPACITY_LIMITS_KEY)
        .maybeSingle();
      if (error) throw error;
      return parseCapacityLimits(row?.setting_value ?? "true");
    },
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  return data ?? true;
}
