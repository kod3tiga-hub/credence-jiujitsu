import { useState, useEffect, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/hooks/use-toast";
import { refusedOffline, showFailureToast } from "@/components/shared/failureToast";
import { supabase } from "@/integrations/supabase/client";

const SETTING_KEY = "schedule_time_slots";

export const normalizeTimes = (value: unknown): string[] => {
  // `site_settings.setting_value` is a text column, so the saved array comes back as
  // its JSON string and must be parsed, or every custom row is lost on reload.
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(
    value.filter((time): time is string => /^\d{2}:\d{2}$/.test(String(time))),
  )).sort();
};

const QUERY_KEY = ["admin", "schedule-time-slots"] as const;
const NO_TIMES: string[] = [];

/** Empty scheduler rows persisted in site_settings and shared by all admins. */
export function useCustomTimeSlots() {
  const queryClient = useQueryClient();
  const [savingTimeSlots, setSavingTimeSlots] = useState(false);

  // Read fresh on every visit - another admin may have added a row.
  const { data: customTimeSlots = NO_TIMES, error: loadError } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("site_settings")
        .select("setting_value")
        .eq("setting_key", SETTING_KEY)
        .maybeSingle();
      if (error) throw error;
      return normalizeTimes(data?.setting_value);
    },
    staleTime: 0,
  });

  useEffect(() => {
    if (!loadError) return;
    console.error("Failed to load schedule time slots:", loadError);
    showFailureToast({
      title: "Couldn't load the empty time rows",
      error: loadError,
      next: "The grid shows only the times that have classes. Reload the page in a moment; if it keeps happening, tap Copy details and send them to the developer.",
    });
  }, [loadError]);

  const persist = useCallback(async (next: string[]) => {
    const normalized = normalizeTimes(next);
    if (refusedOffline("Couldn't save the time rows")) return false;
    setSavingTimeSlots(true);
    const { error } = await supabase
      .from("site_settings")
      .upsert({
        setting_key: SETTING_KEY,
        // setting_value is a text column - store the array as JSON.
        setting_value: JSON.stringify(normalized),
        type: "json",
        description: "Admin-managed empty rows shown in the schedule grid",
      }, { onConflict: "setting_key" });
    setSavingTimeSlots(false);

    if (error) {
      console.error("Failed to save schedule time slots:", error);
      showFailureToast({ title: "Couldn't save the time rows", error, unchanged: "The rows are as they were." });
      return false;
    }
    queryClient.setQueryData(QUERY_KEY, normalized);
    return true;
  }, [queryClient]);

  const addCustomTime = useCallback(async (time: string) => {
    if (!time || customTimeSlots.includes(time)) {
      toast({ title: "That time slot already exists", tone: "info" });
      return false;
    }
    return persist([...customTimeSlots, time]);
  }, [customTimeSlots, persist]);

  const updateCustomTime = useCallback(async (currentTime: string, nextTime: string) => {
    if (!nextTime || currentTime === nextTime) return true;
    if (customTimeSlots.includes(nextTime)) {
      toast({ title: "That time slot already exists", tone: "info" });
      return false;
    }
    return persist(customTimeSlots.map((time) => time === currentTime ? nextTime : time));
  }, [customTimeSlots, persist]);

  const removeCustomTime = useCallback(async (time: string) => {
    return persist(customTimeSlots.filter((item) => item !== time));
  }, [customTimeSlots, persist]);

  return {
    customTimeSlots,
    savingTimeSlots,
    addCustomTime,
    updateCustomTime,
    removeCustomTime,
  };
}
