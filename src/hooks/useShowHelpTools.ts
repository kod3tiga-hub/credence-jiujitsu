import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseShowHelpTools, SHOW_HELP_TOOLS_KEY } from "@/lib/helpTools";

/** Not in PERSISTED_PUBLIC_KEYS: a switch turned off must hold on the next load. */
export const SHOW_HELP_TOOLS_QUERY_KEY = ["show-help-tools"] as const;

/**
 * Whether the admin help tools are shown (Site Settings → Show help tools, src/lib/helpTools.ts).
 * `undefined` while the setting loads - the tools wait for it, so a Help button never flashes on
 * while the switch is off. When it cannot be read the tools show (the default).
 */
export function useShowHelpTools(): boolean | undefined {
  const { data, isError } = useQuery({
    queryKey: SHOW_HELP_TOOLS_QUERY_KEY,
    queryFn: async (): Promise<boolean> => {
      const { data: row, error } = await supabase
        .from("site_settings")
        .select("setting_value")
        .eq("setting_key", SHOW_HELP_TOOLS_KEY)
        .maybeSingle();
      if (error) throw error;
      return parseShowHelpTools(row?.setting_value ?? "true");
    },
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  return isError ? true : data;
}
