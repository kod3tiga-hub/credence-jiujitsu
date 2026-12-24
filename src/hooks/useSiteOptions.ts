import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  ALLOW_REGISTRATIONS_KEY,
  MAINTENANCE_MODE_KEY,
  parseAllowRegistrations,
  parseMaintenanceMode,
} from "@/lib/siteOptions";

/**
 * Not in PERSISTED_PUBLIC_KEYS on purpose (and not read through `["site-settings"]`, which
 * is kept for 24 h): switching maintenance on must reach a returning visitor within a
 * minute, not tomorrow.
 */
export const SITE_OPTIONS_QUERY_KEY = ["site-options"] as const;

export interface SiteOptions {
  maintenanceMode: boolean;
  allowRegistrations: boolean;
}

/** Maintenance Mode + Allow New Registrations (see src/lib/siteOptions.ts). */
export function useSiteOptions() {
  return useQuery({
    queryKey: SITE_OPTIONS_QUERY_KEY,
    queryFn: async (): Promise<SiteOptions> => {
      const { data, error } = await supabase
        .from("site_settings")
        .select("setting_key, setting_value")
        .in("setting_key", [MAINTENANCE_MODE_KEY, ALLOW_REGISTRATIONS_KEY]);
      if (error) throw error;
      const map = new Map((data || []).map((row) => [row.setting_key, row.setting_value]));
      return {
        maintenanceMode: parseMaintenanceMode(map.get(MAINTENANCE_MODE_KEY)),
        allowRegistrations: parseAllowRegistrations(map.get(ALLOW_REGISTRATIONS_KEY)),
      };
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}
