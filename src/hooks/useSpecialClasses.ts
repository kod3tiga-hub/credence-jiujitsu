import { useQuery } from "@tanstack/react-query";
import { addDays, formatYmd, parseYmd, todayJakartaYmd } from "@/lib/format";
import { useClassCapacityLimits } from "@/hooks/useClassCapacityLimits";
import { fetchSpecialClassSessions, type SpecialClassSession } from "@/services/specialClasses/specialClassQueries";

/** How far ahead the homepage and the content editor look for special classes. */
export const SPECIAL_CLASS_HORIZON_DAYS = 60;

/**
 * Upcoming special classes - today onwards, sessions that have not ended yet.
 * Deliberately not persisted to localStorage: it is time-sensitive, and a stale
 * copy would announce a session that is already over.
 */
export function useSpecialClasses({ enabled = true }: { enabled?: boolean } = {}) {
  const capacityLimitsOn = useClassCapacityLimits();
  const today = todayJakartaYmd();

  return useQuery<SpecialClassSession[]>({
    queryKey: ["special-classes", "upcoming", today, capacityLimitsOn],
    staleTime: 60_000,
    enabled,
    queryFn: async () => {
      const to = formatYmd(addDays(parseYmd(today), SPECIAL_CLASS_HORIZON_DAYS));
      const sessions = await fetchSpecialClassSessions(today, to, { capacityLimitsOn });
      const nowHHMM = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date());
      return sessions.filter((s) => s.sessionDate > today || (s.endTime || "23:59") > nowHHMM);
    },
  });
}
