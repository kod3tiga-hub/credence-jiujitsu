import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseShowHelpTools, SHOW_ASK_KEY } from "@/lib/helpTools";

/** Not in PERSISTED_PUBLIC_KEYS: a switch turned off must hold on the next load. */
export const SHOW_ASK_QUERY_KEY = ["show-ask"] as const;

/**
 * Whether **Ask** is shown (Site Settings → Show Ask, src/lib/helpTools.ts), apart from Show help
 * tools. `undefined` while the setting loads - Ask waits for it, so it never flashes on while the
 * switch is off. When it cannot be read Ask shows (the default).
 */
export function useShowAsk(): boolean | undefined {
  const { data, isError } = useQuery({
    queryKey: SHOW_ASK_QUERY_KEY,
    queryFn: async (): Promise<boolean> => {
      const { data: row, error } = await supabase
        .from("site_settings")
        .select("setting_value")
        .eq("setting_key", SHOW_ASK_KEY)
        .maybeSingle();
      if (error) throw error;
      return parseShowHelpTools(row?.setting_value ?? "true");
    },
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  return isError ? true : data;
}
