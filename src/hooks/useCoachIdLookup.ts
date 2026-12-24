import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { coachIdByName } from "@/lib/recordLinks";

type CoachDirectoryRow = { id: string; user_id: string | null; full_name: string | null; name: string | null };
const NO_COACHES: CoachDirectoryRow[] = [];

/**
 * Every coach's id, account id and names, for rows that link to Coach Detail without carrying the
 * coach's `coaches.id`. A failed read leaves the names as plain text - a link is a
 * convenience here, not the page's data.
 */
function useCoachDirectory(): CoachDirectoryRow[] {
  const { data } = useQuery({
    queryKey: ["admin", "coach-directory"],
    queryFn: async () => {
      const { data: rows, error } = await supabase.from("coaches").select("id, user_id, full_name, name");
      if (error) throw error;
      return (rows ?? []) as CoachDirectoryRow[];
    },
    staleTime: 5 * 60_000,
  });
  return data ?? NO_COACHES;
}

/** A coach's name (a booking's coach snapshot, Member Detail's Instructor column) → their `coaches.id`. */
export function useCoachIdLookup(): (name: string | null | undefined) => string | null {
  const coaches = useCoachDirectory();
  return useCallback((name) => coachIdByName(coaches, name), [coaches]);
}

/** A coach's account id (a coach who trained in a session) → their `coaches.id`. */
export function useCoachIdByAccount(): (userId: string | null | undefined) => string | null {
  const coaches = useCoachDirectory();
  return useCallback((userId) => (userId ? coaches.find((c) => c.user_id === userId)?.id ?? null : null), [coaches]);
}
